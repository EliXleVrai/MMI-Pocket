-- L'énergie naturelle est plafonnée, mais les récompenses peuvent dépasser le maximum.
-- Le maximum reste une limite de recharge et d'achat, pas une limite de stockage.

CREATE OR REPLACE FUNCTION public.recharge_player_energy()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.player_wallets%ROWTYPE;
  v_now timestamptz := now();
  v_elapsed integer := 0;
  v_new_energy integer;
  v_new_timestamp timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non connecté';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.player_wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Portefeuille introuvable';
  END IF;

  -- Au-dessus du maximum, on conserve toute l'énergie bonus.
  -- La recharge naturelle est suspendue jusqu'à repasser sous le maximum.
  IF v_wallet.energy >= v_wallet.max_energy THEN
    v_new_energy := v_wallet.energy;
    v_new_timestamp := v_now;
  ELSE
    v_elapsed := GREATEST(
      FLOOR(
        EXTRACT(EPOCH FROM (v_now - v_wallet.energy_last_recharged_at)) / 600
      )::integer,
      0
    );

    v_new_energy := LEAST(
      v_wallet.max_energy,
      v_wallet.energy + v_elapsed
    );

    IF v_new_energy >= v_wallet.max_energy THEN
      v_new_timestamp := v_now;
    ELSE
      v_new_timestamp :=
        v_wallet.energy_last_recharged_at
        + (v_elapsed * interval '10 minutes');
    END IF;
  END IF;

  UPDATE public.player_wallets
  SET
    energy = v_new_energy,
    energy_last_recharged_at = v_new_timestamp,
    updated_at = v_now
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object(
    'energy', v_new_energy,
    'max_energy', v_wallet.max_energy,
    'next_energy_at',
      CASE
        WHEN v_new_energy >= v_wallet.max_energy THEN NULL
        ELSE v_new_timestamp + interval '10 minutes'
      END
  );
END;
$function$;

-- Fonction interne réutilisable par les futures récompenses et objets d'inventaire.
-- Elle ajoute l'énergie sans plafond et suspend le timer si le joueur atteint/dépasse 10.
CREATE OR REPLACE FUNCTION public.grant_player_energy(
  p_user_id uuid,
  p_amount integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_energy integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Joueur invalide.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'La quantité d’énergie doit être positive.';
  END IF;

  UPDATE public.player_wallets
  SET
    energy = energy + p_amount,
    energy_last_recharged_at = CASE
      WHEN energy + p_amount >= max_energy THEN now()
      ELSE energy_last_recharged_at
    END,
    updated_at = now()
  WHERE user_id = p_user_id
  RETURNING energy INTO v_energy;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Portefeuille introuvable.';
  END IF;

  RETURN v_energy;
END;
$function$;

-- La fonction est destinée à être appelée depuis d'autres fonctions SECURITY DEFINER,
-- pas directement par les clients.
REVOKE ALL ON FUNCTION public.grant_player_energy(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_player_energy(uuid, integer) TO service_role;

-- Récompense du calendrier : ne plus plafonner l'énergie obtenue.
DO $migration$
DECLARE
  v_definition text;
  v_replacement text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.claim_christmas_advent_reward(integer)'::regprocedure
  );

  v_replacement := replace(
    v_definition,
    'energy = LEAST(
          max_energy,
          energy + v_reward.reward_amount
        ),',
    'energy = energy + v_reward.reward_amount,
        energy_last_recharged_at = CASE
          WHEN energy + v_reward.reward_amount >= max_energy THEN now()
          ELSE energy_last_recharged_at
        END,'
  );

  IF v_replacement = v_definition THEN
    RAISE EXCEPTION 'Impossible de modifier la branche énergie de claim_christmas_advent_reward.';
  END IF;

  EXECUTE v_replacement;
END;
$migration$;

-- Si un booster fait passer le joueur de plus de 10 à moins de 10,
-- le timer naturel repart au moment de cette dépense.
DO $migration$
DECLARE
  v_definition text;
  v_replacement text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.open_booster(uuid)'::regprocedure
  );

  v_replacement := replace(
    v_definition,
    'energy = energy - v_booster.energy_cost,
    updated_at = now()',
    'energy = energy - v_booster.energy_cost,
    energy_last_recharged_at = CASE
      WHEN energy >= max_energy THEN now()
      ELSE energy_last_recharged_at
    END,
    updated_at = now()'
  );

  IF v_replacement = v_definition THEN
    RAISE EXCEPTION 'Impossible de modifier la dépense d’énergie de open_booster.';
  END IF;

  EXECUTE v_replacement;
END;
$migration$;

-- Les achats restent limités à l'espace disponible jusqu'au maximum normal.
