-- Durcit la validation du payload RPC et retire l'exécution directe du trigger.

create or replace function public.replace_battle_deck_cards(
  p_deck_id uuid,
  p_cards jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_item record;
begin
  if v_user_id is null then
    raise exception 'Connexion requise.';
  end if;

  if p_cards is null or jsonb_typeof(p_cards) <> 'array' then
    raise exception 'La liste des cartes doit être un tableau JSON.';
  end if;

  perform 1
  from public.battle_decks d
  join public.profiles p on p.id = d.user_id
  where d.id = p_deck_id
    and d.user_id = v_user_id
    and p.role = 'admin'
  for update of d;

  if not found then
    raise exception 'Deck introuvable ou accès refusé.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_cards) as x(card_id uuid, quantity integer)
    group by x.card_id
    having count(*) > 1
  ) then
    raise exception 'Une carte ne peut apparaître qu’une seule ligne dans le deck.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_cards) as x(card_id uuid, quantity integer)
    where x.card_id is null or x.quantity is null or x.quantity < 1
  ) then
    raise exception 'Chaque entrée doit avoir une carte et une quantité positive.';
  end if;

  delete from public.battle_deck_cards
  where deck_id = p_deck_id;

  for v_item in
    select x.card_id, x.quantity
    from jsonb_to_recordset(p_cards) as x(card_id uuid, quantity integer)
  loop
    insert into public.battle_deck_cards(deck_id, card_id, quantity)
    values (p_deck_id, v_item.card_id, v_item.quantity);
  end loop;
end;
$$;

revoke execute on function public.enforce_battle_deck_card_limit() from public, anon, authenticated;
revoke execute on function public.replace_battle_deck_cards(uuid, jsonb) from public, anon;
grant execute on function public.replace_battle_deck_cards(uuid, jsonb) to authenticated;
