create or replace function public.equip_battle_object(p_match_id uuid,p_unit_id uuid,p_card_instance_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_match public.battle_matches%rowtype;
  v_player public.battle_match_players%rowtype;
  v_unit public.battle_match_units%rowtype;
  v_card public.battle_match_cards%rowtype;
  v_equipped jsonb;
  v_cost integer;
begin
  if v_uid is null then raise exception 'Authentification requise.'; end if;
  select * into v_match from public.battle_matches where id=p_match_id for update;
  if not found or v_match.status <> 'active' then raise exception 'Partie indisponible.'; end if;
  select * into v_player from public.battle_match_players where match_id=p_match_id and seat=v_match.active_seat for update;
  if v_player.user_id is distinct from v_uid then raise exception 'Ce n’est pas votre tour.'; end if;
  select * into v_unit from public.battle_match_units where id=p_unit_id and match_id=p_match_id and owner_seat=v_player.seat for update;
  if not found then raise exception 'Personnage introuvable.'; end if;
  if not p_card_instance_id = any(v_player.hand) then raise exception 'Cet objet n’est pas dans votre main.'; end if;
  select * into v_card from public.battle_match_cards where id=p_card_instance_id and match_id=p_match_id and owner_seat=v_player.seat;
  if not found or v_card.snapshot->>'genre' <> 'Objet' then raise exception 'Cette carte n’est pas un Objet.'; end if;
  v_equipped := coalesce(v_unit.equipped_objects,'[]'::jsonb);
  if jsonb_typeof(v_equipped) <> 'array' then raise exception 'Équipement du personnage invalide.'; end if;
  if jsonb_array_length(v_equipped) >= 2 then raise exception 'Ce personnage porte déjà deux objets.'; end if;
  v_cost := greatest(0,coalesce((v_card.snapshot->>'energy_cost')::integer,0));
  if v_player.energy < v_cost then raise exception 'Énergie insuffisante.'; end if;
  update public.battle_match_units set equipped_objects=v_equipped || jsonb_build_array(jsonb_build_object('match_card_id',v_card.id,'name',v_card.snapshot->>'name','image_url',v_card.snapshot->>'image_url')) where id=v_unit.id;
  update public.battle_match_players set energy=energy-v_cost,hand=array_remove(hand,p_card_instance_id) where id=v_player.id;
  insert into public.battle_match_actions(match_id,turn_number,actor_seat,action_type,payload) values(p_match_id,v_match.turn_number,v_player.seat,'equip_object',jsonb_build_object('unit_id',p_unit_id,'card_instance_id',p_card_instance_id));
  return jsonb_build_object('success',true,'action','equip_object');
end;
$$;
revoke all on function public.equip_battle_object(uuid,uuid,uuid) from public, anon;
grant execute on function public.equip_battle_object(uuid,uuid,uuid) to authenticated;
