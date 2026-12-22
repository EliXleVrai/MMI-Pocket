DO $$
DECLARE
  v_def text;
  v_old text := '1 + CASE WHEN (turn_count + 1) % 3 = 0 THEN 1 ELSE 0 END';
  v_new text := '1 + floor((turn_count + 1)::numeric / 5)::int';
  v_count int;
BEGIN
  SELECT pg_get_functiondef('public.perform_battle_action(uuid,text,jsonb)'::regprocedure)
  INTO v_def;

  v_count := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Nombre inattendu de calculs d’énergie (%) ; fonction non modifiée.', v_count;
  END IF;

  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;
END $$;
