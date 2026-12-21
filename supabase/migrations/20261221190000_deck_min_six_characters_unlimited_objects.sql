-- Nouvelle composition des decks : minimum 6 personnages et aucun plafond dédié aux objets.

create or replace function public.enforce_battle_deck_card_limit()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_genre text;
  v_owned integer := 0;
  v_total integer := 0;
  v_category_total integer := 0;
begin
  if v_user_id is null then raise exception 'Connexion requise pour modifier un deck.'; end if;
  if tg_op = 'UPDATE' and (new.deck_id <> old.deck_id or new.card_id <> old.card_id) then
    raise exception 'Pour déplacer une carte, retire-la puis ajoute-la dans le deck souhaité.';
  end if;
  perform 1 from public.battle_decks d join public.profiles p on p.id = d.user_id
  where d.id = new.deck_id and d.user_id = v_user_id and p.role = 'admin' for update of d;
  if not found then raise exception 'Deck introuvable ou accès refusé.'; end if;
  select c.genre into v_genre from public.cards c where c.id = new.card_id and c.is_active = true;
  if v_genre is null then raise exception 'Cette carte est inactive ou introuvable.'; end if;
  select coalesce(sum(pc.quantity),0)::integer into v_owned from public.player_cards pc
  where pc.user_id = v_user_id and pc.card_id = new.card_id;
  if new.quantity > v_owned then raise exception 'Quantité insuffisante dans ta collection pour cette carte.'; end if;
  if v_genre = 'Personnage' and new.quantity <> 1 then
    raise exception 'Les personnages ne peuvent pas avoir de doublons dans un deck.';
  end if;
  select coalesce(sum(bdc.quantity),0)::integer into v_total from public.battle_deck_cards bdc
  where bdc.deck_id = new.deck_id and (tg_op = 'INSERT' or bdc.card_id <> old.card_id);
  if v_total + new.quantity > 20 then raise exception 'Un deck ne peut pas contenir plus de 20 cartes.'; end if;
  select coalesce(sum(bdc.quantity),0)::integer into v_category_total
  from public.battle_deck_cards bdc join public.cards c on c.id = bdc.card_id
  where bdc.deck_id = new.deck_id and c.genre = v_genre
    and (tg_op = 'INSERT' or bdc.card_id <> old.card_id);
  if v_genre = 'Personnage' and v_category_total + new.quantity > 9 then
    raise exception 'Un deck ne peut pas contenir plus de 9 personnages.';
  elsif v_genre = 'Terrain' and v_category_total + new.quantity > 3 then
    raise exception 'Un deck ne peut pas contenir plus de 3 terrains.';
  end if;
  return new;
end;
$$;

create or replace function public.replace_battle_deck_cards(p_deck_id uuid,p_cards jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_item record;
  v_total integer;
  v_characters integer;
begin
  if v_user_id is null then raise exception 'Connexion requise.'; end if;
  if p_cards is null or jsonb_typeof(p_cards) <> 'array' then raise exception 'La liste des cartes doit être un tableau JSON.'; end if;
  perform 1 from public.battle_decks d join public.profiles p on p.id = d.user_id
  where d.id = p_deck_id and d.user_id = v_user_id and p.role = 'admin' for update of d;
  if not found then raise exception 'Deck introuvable ou accès refusé.'; end if;
  if exists(select 1 from jsonb_to_recordset(p_cards) as x(card_id uuid,quantity integer) group by x.card_id having count(*) > 1) then
    raise exception 'Une carte ne peut apparaître qu’une seule ligne dans le deck.';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_cards) as x(card_id uuid,quantity integer) where x.card_id is null or x.quantity is null or x.quantity < 1) then
    raise exception 'Chaque entrée doit avoir une carte et une quantité positive.';
  end if;
  select coalesce(sum(x.quantity),0)::integer,
    coalesce(sum(case when c.genre = 'Personnage' then x.quantity else 0 end),0)::integer
  into v_total,v_characters
  from jsonb_to_recordset(p_cards) as x(card_id uuid,quantity integer) join public.cards c on c.id = x.card_id;
  if v_total > 20 then raise exception 'Un deck ne peut pas contenir plus de 20 cartes.'; end if;
  if v_total = 20 and v_characters < 6 then raise exception 'Un deck complet doit contenir au moins 6 personnages.'; end if;
  delete from public.battle_deck_cards where deck_id = p_deck_id;
  for v_item in select x.card_id,x.quantity from jsonb_to_recordset(p_cards) as x(card_id uuid,quantity integer)
  loop insert into public.battle_deck_cards(deck_id,card_id,quantity) values(p_deck_id,v_item.card_id,v_item.quantity); end loop;
end;
$$;

revoke execute on function public.enforce_battle_deck_card_limit() from public,anon,authenticated;
revoke execute on function public.replace_battle_deck_cards(uuid,jsonb) from public,anon;
grant execute on function public.replace_battle_deck_cards(uuid,jsonb) to authenticated;
