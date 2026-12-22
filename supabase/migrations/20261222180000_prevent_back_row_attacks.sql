DO $$
DECLARE
  v_def text;
  v_attack_old text := '    IF v_unit.has_acted THEN RAISE EXCEPTION ''Ce personnage a déjà agi.''; END IF;';
  v_attack_new text := '    IF v_unit.row_position = ''back'' THEN RAISE EXCEPTION ''Un personnage en ligne arrière ne peut pas attaquer.''; END IF;' || chr(10) ||
                       '    IF v_unit.has_acted THEN RAISE EXCEPTION ''Ce personnage a déjà agi.''; END IF;';
  v_ai_old text := 'WHERE match_id = p_match_id AND owner_seat = 2 AND has_acted = false';
  v_ai_new text := 'WHERE match_id = p_match_id AND owner_seat = 2 AND row_position = ''front'' AND has_acted = false';
BEGIN
  SELECT pg_get_functiondef('public.perform_battle_action(uuid,text,jsonb)'::regprocedure) INTO v_def;
  IF (length(v_def)-length(replace(v_def,v_attack_old,'')))/length(v_attack_old) <> 1 THEN
    RAISE EXCEPTION 'Bloc attaque joueur introuvable ou multiple ; fonction non modifiée.';
  END IF;
  IF (length(v_def)-length(replace(v_def,v_ai_old,'')))/length(v_ai_old) <> 1 THEN
    RAISE EXCEPTION 'Boucle attaque IA introuvable ou multiple ; fonction non modifiée.';
  END IF;
  v_def := replace(v_def,v_attack_old,v_attack_new);
  v_def := replace(v_def,v_ai_old,v_ai_new);
  EXECUTE v_def;
END $$;
