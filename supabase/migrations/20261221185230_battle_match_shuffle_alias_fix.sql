create or replace function public.create_battle_match(p_deck_id uuid, p_mode text default 'ai')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_match_id uuid;
  v_deck_user_id uuid;
  v_total integer;
  v_characters integer;
  v_unconfigured integer;
  v_card record;
  v_copy integer;
  v_snapshot jsonb;
  v_card_instance_id uuid;
  v_draw_pile uuid[] := '{}';
begin
  if v_user_id is null then raise exception 'Authentification requise.'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_user_id and p.role = 'admin') then
    raise exception 'Accès réservé aux administrateurs.';
  end if;
  if p_mode is null or p_mode not in ('ai', 'pvp') then raise exception 'Mode de combat invalide.'; end if;

  select d.user_id into v_deck_user_id from public.battle_decks d where d.id = p_deck_id;
  if v_deck_user_id is distinct from v_user_id then raise exception 'Deck introuvable ou non autorisé.'; end if;

  select coalesce(sum(bdc.quantity), 0),
         coalesce(sum(case when c.genre = 'Personnage' then bdc.quantity else 0 end), 0),
         count(*) filter (where def.card_id is null)
  into v_total, v_characters, v_unconfigured
  from public.battle_deck_cards bdc
  join public.cards c on c.id = bdc.card_id
  left join public.battle_card_definitions def on def.card_id = c.id
  where bdc.deck_id = p_deck_id and c.is_active;

  if v_total <> 20 then raise exception 'Le deck doit contenir exactement 20 cartes.'; end if;
  if v_characters < 6 then raise exception 'Le deck doit contenir au moins 6 personnages.'; end if;
  if v_unconfigured > 0 then raise exception 'Toutes les cartes du deck doivent être configurées pour le combat.'; end if;

  insert into public.battle_matches(mode, created_by, status)
  values (p_mode, v_user_id, 'waiting') returning id into v_match_id;

  insert into public.battle_match_players(match_id, seat, user_id, deck_id, energy)
  values (v_match_id, 1, v_user_id, p_deck_id, 1);

  for v_card in
    select c.id, c.name, c.description, c.image_url, c.rarity, c.genre,
           def.max_hp, def.attack, def.defense, def.energy_cost, def.move_cost, def.effect_data,
           coalesce((
             select jsonb_agg(jsonb_build_object(
               'id', s.id, 'name', s.name, 'description', s.description,
               'category', s.category, 'energy_cost', s.energy_cost,
               'cooldown_turns', s.cooldown_turns, 'target_config', s.target_config,
               'effects', s.effects, 'activation_conditions', s.activation_conditions
             ) order by bcs.slot)
             from public.battle_card_skills bcs
             join public.battle_skills s on s.id = bcs.skill_id and s.is_active
             where bcs.card_id = c.id
           ), '[]'::jsonb) as skills,
           bdc.quantity
    from public.battle_deck_cards bdc
    join public.cards c on c.id = bdc.card_id
    join public.battle_card_definitions def on def.card_id = c.id
    where bdc.deck_id = p_deck_id and c.is_active
    order by c.id
  loop
    v_snapshot := jsonb_build_object(
      'card_id', v_card.id, 'name', v_card.name, 'description', v_card.description,
      'image_url', v_card.image_url, 'rarity', v_card.rarity, 'genre', v_card.genre,
      'max_hp', v_card.max_hp, 'attack', v_card.attack, 'defense', v_card.defense,
      'energy_cost', v_card.energy_cost, 'move_cost', v_card.move_cost,
      'effect_data', v_card.effect_data, 'skills', v_card.skills
    );
    for v_copy in 1..v_card.quantity loop
      insert into public.battle_match_cards(match_id, owner_seat, source_card_id, copy_number, snapshot)
      values (v_match_id, 1, v_card.id, v_copy, v_snapshot)
      returning id into v_card_instance_id;
      v_draw_pile := array_append(v_draw_pile, v_card_instance_id);
    end loop;
  end loop;

  select coalesce(array_agg(card_instance_id order by random()), '{}')
  into v_draw_pile from unnest(v_draw_pile) as u(card_instance_id);

  update public.battle_match_players set draw_pile = v_draw_pile
  where match_id = v_match_id and seat = 1;

  if p_mode = 'ai' then
    insert into public.battle_match_players(match_id, seat, is_ai, energy)
    values (v_match_id, 2, true, 1);
  end if;
  return v_match_id;
end;
$$;
revoke all on function public.create_battle_match(uuid, text) from public;
revoke all on function public.create_battle_match(uuid, text) from anon;
grant execute on function public.create_battle_match(uuid, text) to authenticated;