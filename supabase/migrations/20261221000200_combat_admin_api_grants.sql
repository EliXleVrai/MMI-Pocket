-- Accès Data API au gestionnaire Combat.
-- Les GRANT autorisent les comptes connectés à appeler l'API ;
-- les politiques RLS restent l'autorité qui limite les lignes aux admins.

grant select, insert, update, delete
on table
  public.battle_card_definitions,
  public.battle_skills,
  public.battle_card_skills
to authenticated;

drop policy if exists "Combat card definitions admin access"
  on public.battle_card_definitions;
create policy "Combat card definitions admin access"
on public.battle_card_definitions
for all to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
);

drop policy if exists "Combat skills admin access"
  on public.battle_skills;
create policy "Combat skills admin access"
on public.battle_skills
for all to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
);

drop policy if exists "Combat card skills admin access"
  on public.battle_card_skills;
create policy "Combat card skills admin access"
on public.battle_card_skills
for all to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  )
);
