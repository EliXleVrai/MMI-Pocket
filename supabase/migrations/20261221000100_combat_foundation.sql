-- MMI Pocket — fondations du système de combat
-- Migration additive : ne modifie aucune table existante du TCG.
-- À exécuter dans Supabase SQL Editor.

create table if not exists public.battle_card_definitions (
  card_id uuid primary key references public.cards(id) on delete cascade,
  max_hp integer check (max_hp is null or max_hp > 0),
  attack integer check (attack is null or attack >= 0),
  defense integer check (defense is null or defense >= 0),
  energy_cost integer not null default 0 check (energy_cost >= 0),
  move_cost integer check (move_cost is null or move_cost >= 0),
  effect_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.battle_skills (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  category text not null default 'active',
  energy_cost integer not null default 0 check (energy_cost >= 0),
  cooldown_turns integer not null default 0 check (cooldown_turns >= 0),
  target_config jsonb not null default '{}'::jsonb,
  effects jsonb not null default '[]'::jsonb,
  activation_conditions jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.battle_card_skills (
  card_id uuid not null references public.cards(id) on delete cascade,
  skill_id uuid not null references public.battle_skills(id) on delete cascade,
  slot smallint not null check (slot between 1 and 2),
  primary key (card_id, slot),
  unique (card_id, skill_id)
);

create table if not exists public.battle_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot smallint not null check (slot between 1 and 3),
  name text not null default 'Mon deck',
  ultimate_card_id uuid references public.cards(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slot)
);

create table if not exists public.battle_deck_cards (
  deck_id uuid not null references public.battle_decks(id) on delete cascade,
  card_id uuid not null references public.cards(id) on delete restrict,
  quantity integer not null default 1 check (quantity between 1 and 20),
  primary key (deck_id, card_id)
);

create index if not exists battle_decks_user_id_idx
  on public.battle_decks(user_id);

create index if not exists battle_card_skills_skill_id_idx
  on public.battle_card_skills(skill_id);

-- Un deck ne peut jamais contenir plus de 20 cartes au total.
-- Le verrou sur la ligne du deck évite les dépassements en cas d'insertions concurrentes.
create or replace function public.enforce_battle_deck_card_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_total integer;
begin
  perform 1
  from public.battle_decks
  where id = new.deck_id
  for update;

  if not found then
    raise exception 'Deck de combat introuvable';
  end if;

  select coalesce(sum(quantity), 0)::integer
    into v_total
  from public.battle_deck_cards
  where deck_id = new.deck_id;

  if tg_op = 'UPDATE' and old.deck_id = new.deck_id then
    v_total := v_total - old.quantity;
  end if;

  if v_total + new.quantity > 20 then
    raise exception 'Un deck de combat ne peut pas contenir plus de 20 cartes';
  end if;

  return new;
end;
$$;

drop trigger if exists battle_deck_cards_limit
  on public.battle_deck_cards;

create trigger battle_deck_cards_limit
before insert or update on public.battle_deck_cards
for each row execute function public.enforce_battle_deck_card_limit();

-- Pour cette première phase, toute la configuration Combat est réservée aux admins.
alter table public.battle_card_definitions enable row level security;
alter table public.battle_skills enable row level security;
alter table public.battle_card_skills enable row level security;
alter table public.battle_decks enable row level security;
alter table public.battle_deck_cards enable row level security;

drop policy if exists "Combat card definitions admin access"
  on public.battle_card_definitions;
create policy "Combat card definitions admin access"
on public.battle_card_definitions
for all to authenticated
using (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
)
with check (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
);

drop policy if exists "Combat skills admin access"
  on public.battle_skills;
create policy "Combat skills admin access"
on public.battle_skills
for all to authenticated
using (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
)
with check (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
);

drop policy if exists "Combat card skills admin access"
  on public.battle_card_skills;
create policy "Combat card skills admin access"
on public.battle_card_skills
for all to authenticated
using (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
)
with check (
  exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
);

drop policy if exists "Combat decks admin access"
  on public.battle_decks;
create policy "Combat decks admin access"
on public.battle_decks
for all to authenticated
using (
  user_id = auth.uid()
  and exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
)
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
);

drop policy if exists "Combat deck cards admin access"
  on public.battle_deck_cards;
create policy "Combat deck cards admin access"
on public.battle_deck_cards
for all to authenticated
using (
  exists (
    select 1
    from public.battle_decks d
    join public.profiles p on p.id = d.user_id
    where d.id = deck_id
      and d.user_id = auth.uid()
      and p.role = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.battle_decks d
    join public.profiles p on p.id = d.user_id
    where d.id = deck_id
      and d.user_id = auth.uid()
      and p.role = 'admin'
  )
);
