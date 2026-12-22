DO $do$
DECLARE
  v_definition text;
  v_old text := 'IF cardinality(v_draw) > 0 THEN';
  v_new text := 'IF cardinality(v_draw) > 0 AND cardinality(v_hand) < 6 THEN';
  v_count integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'perform_battle_action'
    AND pg_get_function_identity_arguments(p.oid) = 'p_match_id uuid, p_action text, p_payload jsonb';

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Fonction perform_battle_action introuvable.';
  END IF;

  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Nombre inattendu de blocs de pioche : % (attendu 3). Fonction non modifiée.', v_count;
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$do$;
