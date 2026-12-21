create table public.battle_matches (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('pvp', 'ai')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'cancelled')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  active_seat smallint not null default 1 check (active_seat in (1, 2)),
  turn_number integer not null default 1 check (turn_number >= 1),
  winner_user_id uuid references public.profiles(id) on delete set null,
  board_state jsonb not null default '{"front": [null, null, null], "back": [null, null, null]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.battle_match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.battle_matches(id) on delete cascade,
  seat smallint not null check (seat in (1, 2)),
  user_id uuid references public.profiles(id) on delete set null,
  deck_id uuid references public.battle_decks(id) on delete set null,
  is_ai boolean not null default false,
  energy integer not null default 1 check (energy >= 0),
  turn_count integer not null default 0 check (turn_count >= 0),
  ultimate_meter integer not null default 0 check (ultimate_meter >= 0),
  hand uuid[] not null default '{}',
  draw_pile uuid[] not null default '{}',
  discard_pile uuid[] not null default '{}',
  unique(match_id, seat),
  check ((is_ai and user_id is null) or (not is_ai and user_id is not null))
);

create unique index battle_match_players_unique_user
  on public.battle_match_players(match_id, user_id)
  where user_id is not null;

create table public.battle_match_cards (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.battle_matches(id) on delete cascade,
  owner_seat smallint not null check (owner_seat in (1, 2)),
  source_card_id uuid not null references public.cards(id) on delete restrict,
  copy_number integer not null default 1 check (copy_number >= 1),
  snapshot jsonb not null,
  unique(match_id, owner_seat, source_card_id, copy_number)
);

create table public.battle_match_units (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.battle_matches(id) on delete cascade,
  owner_seat smallint not null check (owner_seat in (1, 2)),
  match_card_id uuid not null unique references public.battle_match_cards(id) on delete restrict,
  row_position text not null check (row_position in ('front', 'back')),
  column_position smallint not null check (column_position between 1 and 3),
  current_hp integer not null check (current_hp >= 0),
  shield integer not null default 0 check (shield >= 0),
  status_effects jsonb not null default '[]'::jsonb,
  equipped_objects jsonb not null default '[]'::jsonb,
  has_acted boolean not null default false,
  has_moved boolean not null default false,
  created_at timestamptz not null default now(),
  unique(match_id, owner_seat, row_position, column_position)
);

create table public.battle_match_actions (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.battle_matches(id) on delete cascade,
  turn_number integer not null,
  actor_seat smallint not null check (actor_seat in (1, 2)),
  action_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index battle_matches_created_by_idx on public.battle_matches(created_by, created_at desc);
create index battle_match_players_user_idx on public.battle_match_players(user_id, match_id);
create index battle_match_cards_match_seat_idx on public.battle_match_cards(match_id, owner_seat);
create index battle_match_units_match_seat_idx on public.battle_match_units(match_id, owner_seat);
create index battle_match_actions_match_idx on public.battle_match_actions(match_id, id);

alter table public.battle_matches enable row level security;
alter table public.battle_match_players enable row level security;
alter table public.battle_match_cards enable row level security;
alter table public.battle_match_units enable row level security;
alter table public.battle_match_actions enable row level security;

create policy "Combat matches admin access" on public.battle_matches
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create policy "Combat match players admin access" on public.battle_match_players
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create policy "Combat match cards admin access" on public.battle_match_cards
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create policy "Combat match units admin access" on public.battle_match_units
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create policy "Combat match actions admin access" on public.battle_match_actions
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create or replace function public.create_battle_match(p_deck_id uuid, p_mode text default 'ai')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_match_id uuid;
  v_deck_user_id uuid;
  v_total integer;
  v_characters integer;
  v_unconfigured integer;
  v_player_id uuid;
  v_card record;
  v_copy integer;
  v_snapshot jsonb;
  v_draw_pile uuid[] := '{}';
begin
  if v_user_id is null then
    raise exception 'Authentification requise.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) then
    raise exception 'Accès réservé aux administrateurs.';
  end if;

  if p_mode not in ('ai', 'pvp') then
    raise exception 'Mode de combat invalide.';
  end if;

  select d.user_id into v_deck_user_id
  from public.battle_decks d
  where d.id = p_deck_id;

  if v_deck_user_id is distinct from v_user_id then
    raise exception 'Deck introuvable ou non autorisé.';
  end if;

  select
    coalesce(sum(bdc.quantity), 0),
    coalesce(sum(case when c.genre = 'Personnage' then bdc.quantity else 0 end), 0),
    count(*) filter (where def.card_id is null)
  into v_total, v_characters, v_unconfigured
  from public.battle_deck_cards bdc
  join public.cards c on c.id = bdc.card_id
  left join public.battle_card_definitions def on def.card_id = c.id
  where bdc.deck_id = p_deck_id and c.is_active;

  if v_total <> 20 then
    raise exception 'Le deck doit contenir exactement 20 cartes.';
  end if;
  if v_characters < 6 then
    raise exception 'Le deck doit contenir au moins 6 personnages.';
  end if;
  if v_unconfigured > 0 then
    raise exception 'Toutes les cartes du deck doivent être configurées pour le combat.';
  end if;

  insert into public.battle_matches(mode, created_by, status)
  values (p_mode, v_user_id, 'waiting')
  returning id into v_match_id;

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
      returning id into v_player_id;
      v_draw_pile := array_append(v_draw_pile, v_player_id);
    end loop;
  end loop;

  select coalesce(array_agg(card_id order by random()), '{}')
  into v_draw_pile
  from unnest(v_draw_pile) as card_id;

  update public.battle_match_players
  set draw_pile = v_draw_pile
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
