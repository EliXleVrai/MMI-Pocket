-- Inventaire des objets détenus par les joueurs.
-- Les pièces et l'énergie restent dans player_wallets : elles ne sont pas dupliquées ici.

create table if not exists public.player_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_type text not null,
  booster_id uuid references public.boosters(id) on delete restrict,
  item_key text,
  quantity integer not null default 1 check (quantity > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_inventory_item_reference_check check (
    (item_type = 'booster' and booster_id is not null and item_key is null)
    or
    (item_type <> 'booster' and booster_id is null and item_key is not null)
  )
);

create unique index if not exists player_inventory_booster_unique
  on public.player_inventory(user_id, booster_id)
  where item_type = 'booster';

create unique index if not exists player_inventory_other_item_unique
  on public.player_inventory(user_id, item_type, item_key)
  where item_type <> 'booster';

create index if not exists player_inventory_user_idx
  on public.player_inventory(user_id);

alter table public.player_inventory enable row level security;

drop policy if exists "Players can read their inventory" on public.player_inventory;
create policy "Players can read their inventory"
  on public.player_inventory for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.player_inventory from anon, authenticated;
grant select on public.player_inventory to authenticated;

-- Ouverture gratuite d'un booster réellement détenu.
-- Le stock est verrouillé et décrémenté dans la même transaction que l'ouverture.
create or replace function public.open_inventory_booster(p_inventory_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_inventory public.player_inventory%rowtype;
  v_booster public.boosters%rowtype;
  v_card public.cards%rowtype;
  v_opening_id uuid;
  v_total_weight numeric;
  v_roll numeric;
  v_selected_rarity public.card_rarity;
  v_i integer;
  v_cards jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Tu dois être connecté.';
  end if;

  select *
  into v_inventory
  from public.player_inventory
  where id = p_inventory_id
    and user_id = v_user_id
    and item_type = 'booster'
  for update;

  if not found or v_inventory.quantity < 1 then
    raise exception 'Ce booster n''est pas présent dans ton inventaire.';
  end if;

  select *
  into v_booster
  from public.boosters
  where id = v_inventory.booster_id
    and is_active = true;

  if not found then
    raise exception 'Ce booster n''est plus disponible.';
  end if;

  if v_inventory.quantity = 1 then
    delete from public.player_inventory
    where id = v_inventory.id;
  else
    update public.player_inventory
    set quantity = quantity - 1,
        updated_at = now()
    where id = v_inventory.id;
  end if;

  insert into public.booster_openings(user_id, booster_id, energy_spent)
  values (v_user_id, v_booster.id, 0)
  returning id into v_opening_id;

  for v_i in 1..v_booster.cards_per_pack loop
    select coalesce(sum(r.weight), 0)
    into v_total_weight
    from public.booster_card_rates r
    where r.booster_id = v_booster.id
      and exists (
        select 1
        from public.cards c
        where c.extension_id = v_booster.extension_id
          and c.rarity = r.rarity
          and c.is_active = true
      );

    if v_total_weight <= 0 then
      raise exception 'Aucune carte disponible pour ce booster.';
    end if;

    v_roll := random() * v_total_weight;

    select weighted.rarity
    into v_selected_rarity
    from (
      select
        r.rarity,
        sum(r.weight) over (order by r.rarity) as cumulative_weight
      from public.booster_card_rates r
      where r.booster_id = v_booster.id
        and exists (
          select 1
          from public.cards c
          where c.extension_id = v_booster.extension_id
            and c.rarity = r.rarity
            and c.is_active = true
        )
    ) weighted
    where weighted.cumulative_weight > v_roll
    order by weighted.cumulative_weight
    limit 1;

    select *
    into v_card
    from public.cards
    where extension_id = v_booster.extension_id
      and rarity = v_selected_rarity
      and is_active = true
    order by random()
    limit 1;

    if not found then
      raise exception 'Impossible de sélectionner une carte.';
    end if;

    insert into public.booster_opening_cards(opening_id, card_id)
    values (v_opening_id, v_card.id);

    insert into public.player_cards(user_id, card_id, quantity)
    values (v_user_id, v_card.id, 1)
    on conflict (user_id, card_id)
    do update set quantity = public.player_cards.quantity + 1;

    v_cards := v_cards || jsonb_build_array(
      jsonb_build_object(
        'id', v_card.id,
        'name', v_card.name,
        'description', v_card.description,
        'rarity', v_card.rarity,
        'image_url', v_card.image_url,
        'card_number', v_card.card_number
      )
    );
  end loop;

  return jsonb_build_object(
    'success', true,
    'opening_id', v_opening_id,
    'booster_id', v_booster.id,
    'booster_name', v_booster.name,
    'energy_spent', 0,
    'cards', v_cards
  );
end;
$function$;

revoke all on function public.open_inventory_booster(uuid) from public, anon;
grant execute on function public.open_inventory_booster(uuid) to authenticated;

-- Le calendrier attribue désormais les boosters sans les ouvrir.
-- On conserve le reste de la fonction actuelle (flocons, pièces, énergie et cartes)
-- en remplaçant uniquement son bloc de traitement des boosters.
do $migration$
declare
  v_definition text;
  v_start integer;
  v_end integer;
  v_replacement text := $replacement$
    -- BOOSTERS : ajout dans l'inventaire, ouverture ultérieure et gratuite
    WHEN 'booster' THEN

      v_category := COALESCE(
        v_reward.reward_data->>'category',
        'classic'
      );

      IF v_category NOT IN ('classic', 'christmas') THEN
        RAISE EXCEPTION 'Catégorie de booster invalide.';
      END IF;

      FOR v_i IN 1..v_reward.reward_amount LOOP

        SELECT *
        INTO v_booster
        FROM public.boosters
        WHERE is_active = true
          AND (
            (
              v_category = 'christmas'
              AND name ILIKE 'Noël%'
            )
            OR
            (
              v_category = 'classic'
              AND name NOT ILIKE 'Noël%'
            )
          )
        ORDER BY random()
        LIMIT 1;

        IF NOT FOUND THEN
          RAISE EXCEPTION
            'Aucun booster actif disponible pour cette catégorie.';
        END IF;

        INSERT INTO public.player_inventory (
          user_id,
          item_type,
          booster_id,
          quantity
        )
        VALUES (
          v_user_id,
          'booster',
          v_booster.id,
          1
        )
        ON CONFLICT (user_id, booster_id)
          WHERE item_type = 'booster'
        DO UPDATE SET
          quantity = public.player_inventory.quantity + 1,
          updated_at = now();

      END LOOP;

$replacement$;
begin
  v_definition := pg_get_functiondef(
    'public.claim_christmas_advent_reward(integer)'::regprocedure
  );

  v_start := strpos(v_definition, '    -- BOOSTERS');
  v_end := strpos(
    v_definition,
    '    ELSE' || chr(10) ||
    '      RAISE EXCEPTION ''Type de récompense inconnu : %'','
  );

  if v_start = 0 or v_end = 0 or v_end <= v_start then
    raise exception
      'Impossible de localiser le bloc BOOSTERS de claim_christmas_advent_reward. Fonction non modifiée.';
  end if;

  v_definition :=
    substring(v_definition from 1 for v_start - 1)
    || v_replacement
    || substring(v_definition from v_end);

  execute v_definition;
end;
$migration$;

