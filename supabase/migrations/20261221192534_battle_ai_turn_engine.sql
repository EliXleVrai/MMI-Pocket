CREATE OR REPLACE FUNCTION public.perform_battle_action(p_match_id uuid, p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.battle_matches%rowtype;
  v_player public.battle_match_players%rowtype;
  v_enemy public.battle_match_players%rowtype;
  v_ai public.battle_match_players%rowtype;
  v_unit public.battle_match_units%rowtype;
  v_target public.battle_match_units%rowtype;
  v_ai_unit public.battle_match_units%rowtype;
  v_card public.battle_match_cards%rowtype;
  v_ai_card public.battle_match_cards%rowtype;
  v_unit_id uuid;
  v_target_id uuid;
  v_card_id uuid;
  v_row text;
  v_col int;
  v_cost int;
  v_damage int;
  v_next int;
  v_hand uuid[];
  v_draw uuid[];
  v_ai_row text;
  v_ai_col int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;

  SELECT * INTO v_match
  FROM public.battle_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND OR v_match.status <> 'active' THEN
    RAISE EXCEPTION 'Partie indisponible.';
  END IF;

  SELECT * INTO v_player
  FROM public.battle_match_players
  WHERE match_id = p_match_id AND seat = v_match.active_seat
  FOR UPDATE;

  IF v_player.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Ce n’est pas votre tour.';
  END IF;

  IF p_action = 'summon' THEN
    v_card_id := (p_payload->>'card_instance_id')::uuid;
    v_row := coalesce(p_payload->>'row_position', 'front');
    v_col := (p_payload->>'column_position')::int;

    IF v_row NOT IN ('front', 'back') OR v_col NOT BETWEEN 1 AND 3 THEN
      RAISE EXCEPTION 'Position invalide.';
    END IF;
    IF NOT v_card_id = ANY(v_player.hand) THEN
      RAISE EXCEPTION 'Cette carte n’est pas dans votre main.';
    END IF;

    SELECT * INTO v_card
    FROM public.battle_match_cards
    WHERE id = v_card_id AND match_id = p_match_id AND owner_seat = v_player.seat;

    IF v_card.snapshot->>'genre' <> 'Personnage' THEN
      RAISE EXCEPTION 'Seuls les personnages peuvent être invoqués.';
    END IF;

    v_cost := coalesce((v_card.snapshot->>'energy_cost')::int, 0);
    IF v_player.energy < v_cost THEN
      RAISE EXCEPTION 'Énergie insuffisante.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_player.seat
        AND row_position = v_row AND column_position = v_col
    ) THEN
      RAISE EXCEPTION 'Cette case est occupée.';
    END IF;
    IF (
      SELECT count(*) FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_player.seat
    ) >= 6 THEN
      RAISE EXCEPTION 'Votre terrain est complet.';
    END IF;
    IF v_row = 'back' AND NOT EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_player.seat
        AND row_position = 'front'
    ) THEN
      RAISE EXCEPTION 'La première ligne doit être occupée avant la deuxième.';
    END IF;

    INSERT INTO public.battle_match_units(
      match_id, owner_seat, match_card_id, row_position, column_position, current_hp
    )
    VALUES (
      p_match_id, v_player.seat, v_card_id, v_row, v_col,
      greatest(1, coalesce((v_card.snapshot->>'max_hp')::int, 1))
    );

    UPDATE public.battle_match_players
    SET energy = energy - v_cost, hand = array_remove(hand, v_card_id)
    WHERE id = v_player.id;

    UPDATE public.battle_matches
    SET board_state = jsonb_set(
      board_state,
      ARRAY[v_row, (v_col - 1)::text],
      to_jsonb(v_card_id),
      true
    ),
    updated_at = now()
    WHERE id = p_match_id;

  ELSIF p_action = 'move' THEN
    v_unit_id := (p_payload->>'unit_id')::uuid;
    v_row := p_payload->>'row_position';
    v_col := (p_payload->>'column_position')::int;

    SELECT * INTO v_unit
    FROM public.battle_match_units
    WHERE id = v_unit_id AND match_id = p_match_id AND owner_seat = v_player.seat
    FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Personnage introuvable.'; END IF;
    IF v_unit.has_moved THEN RAISE EXCEPTION 'Ce personnage a déjà été déplacé.'; END IF;
    IF v_row NOT IN ('front', 'back') OR v_col NOT BETWEEN 1 AND 3 THEN
      RAISE EXCEPTION 'Destination invalide.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_player.seat
        AND row_position = v_row AND column_position = v_col
    ) THEN
      RAISE EXCEPTION 'Case occupée.';
    END IF;
    IF v_row = 'back' AND NOT EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_player.seat
        AND row_position = 'front'
    ) THEN
      RAISE EXCEPTION 'La première ligne doit être occupée.';
    END IF;

    SELECT coalesce((snapshot->>'move_cost')::int, 0) INTO v_cost
    FROM public.battle_match_cards WHERE id = v_unit.match_card_id;

    IF v_player.energy < coalesce(v_cost, 0) THEN
      RAISE EXCEPTION 'Énergie insuffisante.';
    END IF;

    UPDATE public.battle_match_players
    SET energy = energy - coalesce(v_cost, 0)
    WHERE id = v_player.id;

    UPDATE public.battle_match_units
    SET row_position = v_row, column_position = v_col, has_moved = true
    WHERE id = v_unit.id;

    UPDATE public.battle_matches
    SET board_state = jsonb_set(
      jsonb_set(
        board_state,
        ARRAY[v_unit.row_position, (v_unit.column_position - 1)::text],
        'null'::jsonb,
        true
      ),
      ARRAY[v_row, (v_col - 1)::text],
      to_jsonb(v_unit.match_card_id),
      true
    ),
    updated_at = now()
    WHERE id = p_match_id;

  ELSIF p_action = 'attack' THEN
    v_unit_id := (p_payload->>'unit_id')::uuid;
    v_target_id := (p_payload->>'target_id')::uuid;

    SELECT * INTO v_unit
    FROM public.battle_match_units
    WHERE id = v_unit_id AND match_id = p_match_id AND owner_seat = v_player.seat
    FOR UPDATE;

    SELECT * INTO v_target
    FROM public.battle_match_units
    WHERE id = v_target_id AND match_id = p_match_id AND owner_seat <> v_player.seat
    FOR UPDATE;

    IF v_unit.id IS NULL OR v_target.id IS NULL THEN
      RAISE EXCEPTION 'Attaquant ou cible introuvable.';
    END IF;
    IF v_unit.has_acted THEN RAISE EXCEPTION 'Ce personnage a déjà agi.'; END IF;
    IF v_target.row_position = 'back' AND EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_target.owner_seat
        AND row_position = 'front'
    ) THEN
      RAISE EXCEPTION 'La deuxième ligne est protégée par la première.';
    END IF;

    SELECT greatest(
      1,
      coalesce((attacker.snapshot->>'attack')::int, 0)
      - coalesce((defender.snapshot->>'defense')::int, 0)
    )
    INTO v_damage
    FROM public.battle_match_cards attacker
    JOIN public.battle_match_cards defender ON defender.id = v_target.match_card_id
    WHERE attacker.id = v_unit.match_card_id;

    UPDATE public.battle_match_units
    SET shield = greatest(0, shield - v_damage),
        current_hp = current_hp - greatest(0, v_damage - shield)
    WHERE id = v_target.id;

    UPDATE public.battle_match_units SET has_acted = true WHERE id = v_unit.id;
    DELETE FROM public.battle_match_units WHERE id = v_target.id AND current_hp <= 0;

    IF NOT EXISTS (
      SELECT 1 FROM public.battle_match_units
      WHERE match_id = p_match_id AND owner_seat = v_target.owner_seat
    ) THEN
      UPDATE public.battle_matches
      SET status = 'finished', winner_user_id = v_uid,
          finished_at = now(), updated_at = now()
      WHERE id = p_match_id;
    END IF;

  ELSIF p_action = 'end_turn' THEN
    v_next := CASE WHEN v_player.seat = 1 THEN 2 ELSE 1 END;

    IF v_match.mode = 'ai' AND v_player.seat = 1 THEN
      UPDATE public.battle_match_units
      SET has_acted = false, has_moved = false
      WHERE match_id = p_match_id AND owner_seat = 2;

      SELECT * INTO v_ai
      FROM public.battle_match_players
      WHERE match_id = p_match_id AND seat = 2
      FOR UPDATE;

      IF NOT FOUND THEN RAISE EXCEPTION 'Le deck adverse de l’IA est absent.'; END IF;

      UPDATE public.battle_match_players
      SET turn_count = turn_count + 1,
          energy = least(10, energy + 1 + CASE WHEN (turn_count + 1) % 3 = 0 THEN 1 ELSE 0 END)
      WHERE id = v_ai.id;

      SELECT hand, draw_pile INTO v_hand, v_draw
      FROM public.battle_match_players WHERE id = v_ai.id;

      IF cardinality(v_draw) > 0 THEN
        v_hand := array_append(v_hand, v_draw[1]);
        v_draw := v_draw[2:cardinality(v_draw)];
        UPDATE public.battle_match_players
        SET hand = v_hand, draw_pile = v_draw
        WHERE id = v_ai.id;
      END IF;

      SELECT * INTO v_ai
      FROM public.battle_match_players WHERE id = v_ai.id;

      -- L’IA invoque le personnage le plus coûteux qu’elle peut payer.
      IF (
        SELECT count(*) FROM public.battle_match_units
        WHERE match_id = p_match_id AND owner_seat = 2
      ) < 6 THEN
        SELECT * INTO v_ai_card
        FROM public.battle_match_cards
        WHERE match_id = p_match_id AND owner_seat = 2
          AND id = ANY(v_ai.hand)
          AND snapshot->>'genre' = 'Personnage'
          AND coalesce((snapshot->>'energy_cost')::int, 0) <= v_ai.energy
        ORDER BY coalesce((snapshot->>'energy_cost')::int, 0) DESC
        LIMIT 1;

        IF FOUND THEN
          v_ai_row := NULL;
          v_ai_col := NULL;

          SELECT gs INTO v_ai_col
          FROM generate_series(1, 3) gs
          WHERE NOT EXISTS (
            SELECT 1 FROM public.battle_match_units u
            WHERE u.match_id = p_match_id AND u.owner_seat = 2
              AND u.row_position = 'front' AND u.column_position = gs
          )
          ORDER BY gs LIMIT 1;

          IF v_ai_col IS NOT NULL THEN
            v_ai_row := 'front';
          ELSE
            SELECT gs INTO v_ai_col
            FROM generate_series(1, 3) gs
            WHERE NOT EXISTS (
              SELECT 1 FROM public.battle_match_units u
              WHERE u.match_id = p_match_id AND u.owner_seat = 2
                AND u.row_position = 'back' AND u.column_position = gs
            )
            ORDER BY gs LIMIT 1;

            IF v_ai_col IS NOT NULL THEN v_ai_row := 'back'; END IF;
          END IF;

          IF v_ai_row IS NOT NULL THEN
            v_cost := coalesce((v_ai_card.snapshot->>'energy_cost')::int, 0);

            INSERT INTO public.battle_match_units(
              match_id, owner_seat, match_card_id, row_position,
              column_position, current_hp
            )
            VALUES (
              p_match_id, 2, v_ai_card.id, v_ai_row, v_ai_col,
              greatest(1, coalesce((v_ai_card.snapshot->>'max_hp')::int, 1))
            );

            UPDATE public.battle_match_players
            SET energy = energy - v_cost, hand = array_remove(hand, v_ai_card.id)
            WHERE id = v_ai.id;

            INSERT INTO public.battle_match_actions(
              match_id, turn_number, actor_seat, action_type, payload
            )
            VALUES (
              p_match_id, v_match.turn_number, 2, 'summon',
              jsonb_build_object('card_instance_id', v_ai_card.id,
                'row_position', v_ai_row, 'column_position', v_ai_col, 'ai', true)
            );
          END IF;
        END IF;
      END IF;

      -- Chaque personnage de l’IA attaque une cible accessible, en priorisant la première ligne.
      FOR v_ai_unit IN
        SELECT * FROM public.battle_match_units
        WHERE match_id = p_match_id AND owner_seat = 2 AND has_acted = false
        ORDER BY CASE row_position WHEN 'front' THEN 0 ELSE 1 END, column_position
      LOOP
        SELECT * INTO v_target
        FROM public.battle_match_units
        WHERE match_id = p_match_id AND owner_seat = 1
        ORDER BY CASE row_position WHEN 'front' THEN 0 ELSE 1 END, column_position
        LIMIT 1
        FOR UPDATE;

        EXIT WHEN NOT FOUND;

        SELECT greatest(
          1,
          coalesce((attacker.snapshot->>'attack')::int, 0)
          - coalesce((defender.snapshot->>'defense')::int, 0)
        )
        INTO v_damage
        FROM public.battle_match_cards attacker
        JOIN public.battle_match_cards defender ON defender.id = v_target.match_card_id
        WHERE attacker.id = v_ai_unit.match_card_id;

        UPDATE public.battle_match_units
        SET shield = greatest(0, shield - v_damage),
            current_hp = current_hp - greatest(0, v_damage - shield)
        WHERE id = v_target.id;

        UPDATE public.battle_match_units SET has_acted = true WHERE id = v_ai_unit.id;
        DELETE FROM public.battle_match_units WHERE id = v_target.id AND current_hp <= 0;

        INSERT INTO public.battle_match_actions(
          match_id, turn_number, actor_seat, action_type, payload
        )
        VALUES (
          p_match_id, v_match.turn_number, 2, 'attack',
          jsonb_build_object('unit_id', v_ai_unit.id, 'target_id', v_target.id, 'damage', v_damage, 'ai', true)
        );
      END LOOP;

      IF NOT EXISTS (
        SELECT 1 FROM public.battle_match_units
        WHERE match_id = p_match_id AND owner_seat = 1
      ) AND EXISTS (
        SELECT 1 FROM public.battle_match_units
        WHERE match_id = p_match_id AND owner_seat = 2
      ) THEN
        UPDATE public.battle_matches
        SET status = 'finished', winner_user_id = NULL,
            finished_at = now(), updated_at = now()
        WHERE id = p_match_id;
      ELSE
        -- Nouveau tour du joueur : recharge d’énergie, actions restaurées et pioche.
        UPDATE public.battle_match_players
        SET turn_count = turn_count + 1,
            energy = least(10, energy + 1 + CASE WHEN (turn_count + 1) % 3 = 0 THEN 1 ELSE 0 END)
        WHERE id = v_player.id;

        UPDATE public.battle_match_units
        SET has_acted = false, has_moved = false
        WHERE match_id = p_match_id AND owner_seat = 1;

        SELECT hand, draw_pile INTO v_hand, v_draw
        FROM public.battle_match_players WHERE id = v_player.id;

        IF cardinality(v_draw) > 0 THEN
          v_hand := array_append(v_hand, v_draw[1]);
          v_draw := v_draw[2:cardinality(v_draw)];
          UPDATE public.battle_match_players
          SET hand = v_hand, draw_pile = v_draw
          WHERE id = v_player.id;
        END IF;

        UPDATE public.battle_matches
        SET active_seat = 1, turn_number = turn_number + 1, updated_at = now()
        WHERE id = p_match_id;
      END IF;

    ELSE
      SELECT * INTO v_enemy
      FROM public.battle_match_players
      WHERE match_id = p_match_id AND seat = v_next
      FOR UPDATE;

      IF NOT FOUND THEN RAISE EXCEPTION 'Le deuxième joueur n’a pas encore rejoint la partie.'; END IF;

      UPDATE public.battle_match_players
      SET turn_count = turn_count + 1,
          energy = least(10, energy + 1 + CASE WHEN (turn_count + 1) % 3 = 0 THEN 1 ELSE 0 END)
      WHERE id = v_enemy.id;

      UPDATE public.battle_match_units
      SET has_acted = false, has_moved = false
      WHERE match_id = p_match_id AND owner_seat = v_next;

      SELECT hand, draw_pile INTO v_hand, v_draw
      FROM public.battle_match_players WHERE id = v_enemy.id;

      IF cardinality(v_draw) > 0 THEN
        v_hand := array_append(v_hand, v_draw[1]);
        v_draw := v_draw[2:cardinality(v_draw)];
        UPDATE public.battle_match_players
        SET hand = v_hand, draw_pile = v_draw
        WHERE id = v_enemy.id;
      END IF;

      UPDATE public.battle_matches
      SET active_seat = v_next, turn_number = turn_number + 1, updated_at = now()
      WHERE id = p_match_id;
    END IF;

  ELSE
    RAISE EXCEPTION 'Action non prise en charge.';
  END IF;

  INSERT INTO public.battle_match_actions(
    match_id, turn_number, actor_seat, action_type, payload
  )
  VALUES (
    p_match_id, v_match.turn_number, v_player.seat, p_action,
    coalesce(p_payload, '{}'::jsonb)
  );

  RETURN jsonb_build_object('success', true, 'action', p_action);
END;
$function$
;
REVOKE ALL ON FUNCTION public.perform_battle_action(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perform_battle_action(uuid, text, jsonb) TO authenticated;
