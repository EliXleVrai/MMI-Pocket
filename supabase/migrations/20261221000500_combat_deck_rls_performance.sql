-- Optimise les politiques RLS des decks : auth.uid() est évalué une seule fois par requête.

drop policy if exists "Combat decks admin access" on public.battle_decks;
create policy "Combat decks admin access"
on public.battle_decks
for all
to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  )
);

drop policy if exists "Combat deck cards admin access" on public.battle_deck_cards;
create policy "Combat deck cards admin access"
on public.battle_deck_cards
for all
to authenticated
using (
  exists (
    select 1
    from public.battle_decks d
    join public.profiles p on p.id = d.user_id
    where d.id = battle_deck_cards.deck_id
      and d.user_id = (select auth.uid())
      and p.role = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.battle_decks d
    join public.profiles p on p.id = d.user_id
    where d.id = battle_deck_cards.deck_id
      and d.user_id = (select auth.uid())
      and p.role = 'admin'
  )
);
