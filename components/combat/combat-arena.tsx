'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Deck = { id: string; name: string; slot: number; totalCards: number; characters: number; unconfigured: number; inactive: number; ready: boolean };
type Player = { id: string; seat: number; user_id: string | null; is_ai: boolean; energy: number; hand: string[]; draw_pile: string[]; discard_pile: string[]; turn_count: number; mulligan_used: boolean };
type Match = { id: string; mode: 'ai' | 'pvp'; status: 'waiting' | 'active' | 'finished' | 'cancelled'; turn_number: number; active_seat: number; created_at: string };
type MatchCard = { id: string; owner_seat: number; snapshot: { name: string; genre: string; image_url: string | null; max_hp: number | null; attack: number | null; defense: number | null; energy_cost: number; move_cost: number | null; skills: {id:string;name:string;description:string;energy_cost:number;cooldown_turns:number;effects:unknown[]}[] } };
type Terrain = { match_id:string; owner_seat:number; match_card_id:string; remaining_turns:number };
type Unit = { id: string; owner_seat: number; match_card_id: string; row_position: 'front'|'back'; column_position: number; current_hp: number; shield: number; has_acted: boolean; has_moved: boolean; equipped_objects?: {match_card_id:string;name:string;image_url:string|null}[] };

const statusLabels: Record<Match['status'], string> = { waiting: 'En attente', active: 'En cours', finished: 'Terminée', cancelled: 'Annulée' };

export function CombatArena() {
  const supabase = createClient();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [cards, setCards] = useState<MatchCard[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [terrain, setTerrain] = useState<Terrain|null>(null);
  const [deckId, setDeckId] = useState('');
  const [mode, setMode] = useState<'ai'|'pvp'>('ai');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [selectedCardId, setSelectedCardId] = useState('');
  const [draggedCardId, setDraggedCardId] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [detailCardId, setDetailCardId] = useState('');
  const [attackChoice, setAttackChoice] = useState<'normal'|'passive'>('normal');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const selectedMatch = matches.find(m => m.id === selectedMatchId) ?? null;
  const ownPlayer = players.find(p => p.seat === 1) ?? null;
  const opponent = players.find(p => p.seat === 2) ?? null;
  const cardMap = useMemo(() => new Map(cards.map(c => [c.id,c])), [cards]);
  const handCards = (ownPlayer?.hand ?? []).map(id => cardMap.get(id)).filter((c): c is MatchCard => Boolean(c));

  async function loadData(keepMatch = true) {
    setLoading(true); setError('');
    const [deckResult, entriesResult, baseCards, definitions, matchResult] = await Promise.all([
      supabase.from('battle_decks').select('id,name,slot').order('slot'),
      supabase.from('battle_deck_cards').select('deck_id,card_id,quantity'),
      supabase.from('cards').select('id,genre,is_active'),
      supabase.from('battle_card_definitions').select('card_id'),
      supabase.from('battle_matches').select('id,mode,status,turn_number,active_seat,created_at').order('created_at',{ascending:false}).limit(20),
    ]);
    const failed = deckResult.error ?? entriesResult.error ?? baseCards.error ?? definitions.error ?? matchResult.error;
    if (failed) { setError(failed.message); setLoading(false); return; }
    const cardById = new Map((baseCards.data ?? []).map(c=>[c.id,c]));
    const configured = new Set((definitions.data ?? []).map(x=>x.card_id));
    const rows = (entriesResult.data ?? []) as {deck_id:string;card_id:string;quantity:number}[];
    const loaded: Deck[] = ((deckResult.data ?? []) as {id:string;name:string;slot:number}[]).map(d=>{
      const list=rows.filter(x=>x.deck_id===d.id);
      const totalCards=list.reduce((s,x)=>s+x.quantity,0);
      const characters=list.reduce((s,x)=>s+(cardById.get(x.card_id)?.genre==='Personnage'?x.quantity:0),0);
      const unconfigured=list.reduce((s,x)=>s+(configured.has(x.card_id)?0:x.quantity),0);
      const inactive=list.reduce((s,x)=>s+(cardById.get(x.card_id)?.is_active===false?x.quantity:0),0);
      return {...d,totalCards,characters,unconfigured,inactive,ready:totalCards===20&&characters>=6&&unconfigured===0&&inactive===0};
    });
    setDecks(loaded); setDeckId(v=>loaded.some(d=>d.id===v)?v:loaded[0]?.id??'');
    const list=(matchResult.data ?? []) as Match[];
    setMatches(list);
    const nextId=keepMatch && list.some(m=>m.id===selectedMatchId && m.status!=='finished' && m.status!=='cancelled')?selectedMatchId:list.find(m=>m.status==='active')?.id??'';
    setSelectedMatchId(nextId);
    setLoading(false);
  }

  async function loadMatch(id: string) {
    if (!id) { setPlayers([]);setCards([]);setUnits([]);setTerrain(null);return; }
    const [p,c,u,t]=await Promise.all([
      supabase.from('battle_match_players').select('id,seat,user_id,is_ai,energy,hand,draw_pile,discard_pile,turn_count,mulligan_used').eq('match_id',id).order('seat'),
      supabase.from('battle_match_cards').select('id,owner_seat,snapshot').eq('match_id',id),
      supabase.from('battle_match_units').select('id,owner_seat,match_card_id,row_position,column_position,current_hp,shield,has_acted,has_moved,equipped_objects').eq('match_id',id),
      supabase.from('battle_match_terrains').select('match_id,owner_seat,match_card_id,remaining_turns').eq('match_id',id).maybeSingle(),
    ]);
    const failed=p.error??c.error??u.error??t.error;
    if(failed){setError(failed.message);return;}
    setPlayers((p.data??[]) as Player[]);setCards((c.data??[]) as MatchCard[]);setUnits((u.data??[]) as Unit[]);setTerrain((t.data??null) as Terrain|null);
  }

  useEffect(()=>{void loadData(false);},[]);
  useEffect(()=>{if(selectedMatchId)void loadMatch(selectedMatchId);},[selectedMatchId]);

  async function runAction(action: string,payload:Record<string,unknown>={}) {
    if(!selectedMatchId||busy)return;
    setBusy(true);setError('');setMessage('');
    const {error:actionError}=await supabase.rpc('perform_battle_action',{p_match_id:selectedMatchId,p_action:action,p_payload:payload});
    if(actionError)setError(actionError.message);
    else {setMessage(action==='end_turn' && selectedMatch?.mode==='ai' ? 'Ton tour est terminé : l’IA a joué automatiquement.' : 'Action effectuée.');await loadMatch(selectedMatchId);await loadData(true);const refreshed=await supabase.from('battle_matches').select('status').eq('id',selectedMatchId).maybeSingle();if(refreshed.data?.status==='finished'||refreshed.data?.status==='cancelled')setSelectedMatchId('');}
    setBusy(false);
  }

  async function createMatch() {
    if (!deckId || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, error: createError } = await supabase.rpc('create_battle_match', {
        p_deck_id: deckId,
        p_mode: mode,
      });
      if (createError) throw createError;
      const newMatchId = typeof data === 'string'
        ? data
        : data && typeof data === 'object' && 'id' in data
          ? String((data as { id: string }).id)
          : '';
      if (!newMatchId) throw new Error('Supabase n’a pas retourné l’identifiant de la partie.');
      setSelectedMatchId(newMatchId);
      setMessage('Partie préparée. Tu peux maintenant lancer le combat.');
      await loadData(false);
      setSelectedMatchId(newMatchId);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Impossible de créer la partie.');
    } finally {
      setBusy(false);
    }
  }

  async function startMatch() {
    if (!selectedMatchId || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, error: startError } = await supabase.rpc('start_battle_match', {
        p_match_id: selectedMatchId,
      });
      if (startError) throw startError;
      if (data && typeof data === 'object' && 'success' in data && !(data as { success: boolean }).success) {
        throw new Error('Supabase n’a pas confirmé le démarrage du combat.');
      }
      await loadMatch(selectedMatchId);
      await loadData(true);
      setMessage('Combat lancé : tes 4 cartes initiales sont en main.');
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Impossible de lancer le combat.');
    } finally {
      setBusy(false);
    }
  }

  async function summon(cardId:string,row:'front'|'back',column:number) {
    await runAction('summon',{card_instance_id:cardId,row_position:row,column_position:column});
    setSelectedCardId('');
  }

  async function equipObject(cardId:string,unitId:string) {
    if(!selectedMatchId||busy)return;
    setBusy(true);setError('');setMessage('');
    const {error:err}=await supabase.rpc('equip_battle_object',{p_match_id:selectedMatchId,p_unit_id:unitId,p_card_instance_id:cardId});
    if(err)setError(err.message);else{setMessage('Objet équipé sur le personnage.');await loadMatch(selectedMatchId);await loadData(true);setSelectedCardId('');}
    setBusy(false);
  }

  async function playTerrain(cardId:string) {
    await runAction('play_terrain',{card_instance_id:cardId});
    setSelectedCardId('');
  }

  async function mulligan() {
    if(!selectedMatchId||busy||ownPlayer?.mulligan_used)return;
    setBusy(true);setError('');setMessage('');
    const {error:err}=await supabase.rpc('mulligan_battle_hand',{p_match_id:selectedMatchId});
    if(err)setError(err.message);else{setMessage('Main renouvelée : un Personnage est garanti.');await loadMatch(selectedMatchId);}
    setBusy(false);
  }

  async function attack(target:Unit) {
    if(!selectedUnitId){setError('Sélectionne d’abord un de tes personnages.');return;}
    await runAction('attack',{unit_id:selectedUnitId,target_id:target.id});
    setSelectedUnitId('');
  }

  async function move(row:'front'|'back',column:number) {
    if(!selectedUnitId){setError('Sélectionne d’abord un de tes personnages.');return;}
    await runAction('move',{unit_id:selectedUnitId,row_position:row,column_position:column});
    setSelectedUnitId('');
  }

  const ownUnits=units.filter(u=>u.owner_seat===1);
  const enemyUnits=units.filter(u=>u.owner_seat===2);
  const renderBoardRow=(row:'front'|'back',seat:1|2)=>(
    <div className={`arena-lane ${seat===1?'arena-friendly-lane':'arena-enemy-lane'}`} key={seat+'-'+row}>
      <div className="arena-lane-label">{row==='front'?'Ligne avant':'Ligne arrière'} <span>{seat===1?'TON CAMP':'CAMP ADVERSE'}</span></div>
      <div className="arena-slots">
        {[1,2,3].map(col=>{
          const unit=units.find(u=>u.owner_seat===seat&&u.row_position===row&&u.column_position===col);
          const card=unit?cardMap.get(unit.match_card_id):null;
          const canDrop=seat===1&&selectedMatch?.status==='active'&&selectedMatch.active_seat===1&&!unit;
          return <button type="button" key={col} className={`arena-slot ${unit?(seat===1?'is-friendly':'is-enemy'):'is-empty'} ${selectedUnitId===unit?.id?'is-selected':''} ${draggedCardId&&canDrop&&cardMap.get(draggedCardId)?.snapshot.genre==='Personnage'?'drop-ready':''} ${draggedCardId&&unit&&seat===1&&cardMap.get(draggedCardId)?.snapshot.genre==='Objet'?'drop-object-ready':''}`}
            disabled={busy||!selectedMatch||selectedMatch.status!=='active'}
            onDragOver={e=>{const dragged=cardMap.get(draggedCardId);if((canDrop&&dragged?.snapshot.genre==='Personnage')||(!!unit&&seat===1&&dragged?.snapshot.genre==='Objet')){e.preventDefault();e.dataTransfer.dropEffect='move';}}}
            onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain')||draggedCardId;const dragged=cardMap.get(id);if(unit&&seat===1&&dragged?.snapshot.genre==='Objet')void equipObject(id,unit.id);else if(canDrop&&id&&dragged?.snapshot.genre==='Personnage')void summon(id,row,col);setDraggedCardId('');}}
            onClick={()=>{if(unit){const selected=cardMap.get(selectedCardId);if(seat===1&&selected?.snapshot.genre==='Objet')void equipObject(selectedCardId,unit.id);else if(seat===1&&row==='front'){setSelectedUnitId(unit.id);setAttackChoice('normal');}else if(seat===1&&row==='back'){setSelectedUnitId('');setError('Un personnage en ligne arrière ne peut pas attaquer.');}else if(seat===2&&selectedUnitId&&selectedMatch?.active_seat===1)void attack(unit);else if(seat===2&&selectedMatch?.active_seat!==1)setDetailCardId(unit.match_card_id);}else if(seat===1&&selectedCardId)void summon(selectedCardId,row,col);else if(seat===1&&selectedUnitId)void move(row,col);}}>
            {unit&&card&&<button type="button" className="arena-inspect-unit" aria-label={'Inspecter '+card.snapshot.name} title="Inspecter la carte" onClick={e=>{e.stopPropagation();setDetailCardId(unit.match_card_id);}}>ⓘ</button>}
            {unit&&card?<div className="arena-unit-card">
              <div className="arena-unit-art">{card.snapshot.image_url?<img src={card.snapshot.image_url} alt=""/>:<span>✦</span>}</div>
              <div className="arena-unit-info"><b>{card.snapshot.name}</b><small>PV {unit.current_hp}/{card.snapshot.max_hp??'—'}</small><div className="arena-unit-bars"><i style={{width:`${Math.max(0,Math.min(100,unit.current_hp/Math.max(1,card.snapshot.max_hp??unit.current_hp)*100))}%`}}/></div><small>⚔ {card.snapshot.attack??0}　🛡 {card.snapshot.defense??0}</small>{unit.shield>0&&<em>✧ Bouclier {unit.shield}</em>}{(unit.equipped_objects??[]).length>0&&<em>✦ {unit.equipped_objects!.length}/2 objet(s)</em>}{unit.has_acted&&<small className="arena-used">Action utilisée</small>}</div>
            </div>:<div className="arena-empty-slot"><span>{col}</span><b>{seat===1&&draggedCardId?'Déposer ici':'Emplacement libre'}</b><small>{row==='front'?'Avant':'Arrière'}</small></div>}
          </button>;
        })}
      </div>
    </div>
  );

  return <section className={`combat-arena ${selectedMatch?.status==='active'?'arena-fullscreen':''}`}>
    <header className="arena-topbar">
      <a href="/deck" className="arena-back">← <span>Retour aux decks</span></a>
      <div className="arena-brand"><span className="arena-brand-mark">✦</span><div><b>MMI POCKET</b><small>ARÈNE TCG</small></div></div>
      <div className="arena-top-actions"><span className={`arena-status ${selectedMatch?.status==='active'?'live':''}`}>{selectedMatch?statusLabels[selectedMatch.status]:'PRÉPARATION'}</span><button type="button" onClick={()=>void loadData()} disabled={loading}>↻</button></div>
    </header>
    <div className="arena-content">
      {!selectedMatch?<div className="arena-lobby">
        <div className="arena-lobby-hero"><span className="combat-eyebrow">MMI POCKET / MODE COMBAT</span><h1>Prépare-toi<br/><i>à combattre.</i></h1><p>Choisis ton deck, entre dans l’arène et fais les bons choix pour prendre l’avantage.</p></div>
        <div className="arena-setup-panel"><h2>Nouvelle bataille</h2><label>Ton deck<select value={deckId} onChange={e=>setDeckId(e.target.value)} disabled={!decks.length}>{decks.map(d=><option key={d.id} value={d.id}>Deck {d.slot} — {d.name} ({d.totalCards}/20)</option>)}</select></label><label>Mode de jeu<select value={mode} onChange={e=>setMode(e.target.value as 'ai'|'pvp')}><option value="ai">⚔ Contre l’IA</option><option value="pvp">♟ Joueur contre joueur</option></select></label><button type="button" className="arena-primary" onClick={()=>void createMatch()} disabled={!decks.find(d=>d.id===deckId)?.ready||busy||loading}>{busy?'Préparation…':'Créer une partie →'}</button>
          {deckId&&!decks.find(d=>d.id===deckId)?.ready&&(()=>{const d=decks.find(x=>x.id===deckId);if(!d)return null;const reasons=[d.totalCards!==20?`${d.totalCards}/20 cartes`:null,d.characters<6?`${d.characters}/6 personnages`:null,d.unconfigured?`${d.unconfigured} carte(s) non configurée(s)`:null,d.inactive?`${d.inactive} carte(s) inactive(s)`:null].filter(Boolean);return <p className="arena-validation">Deck non prêt : {reasons.join(' · ')}</p>;})()}
        </div>
        {matches.length>0&&<div className="arena-recent"><h3>Parties récentes</h3>{matches.slice(0,5).map(m=><button key={m.id} type="button" onClick={()=>setSelectedMatchId(m.id)}><span>{m.mode==='ai'?'Combat contre l’IA':'Combat PvP'} · Tour {m.turn_number}</span><b>{statusLabels[m.status]} →</b></button>)}</div>}
      </div>:selectedMatch.status==='waiting'?<div className="arena-waiting">
        <span className="combat-eyebrow">PARTIE PRÉPARÉE</span><h1>Prêt au combat ?</h1><p>Ton deck est prêt. Lance la partie pour distribuer les cartes et commencer le duel.</p><div className="arena-waiting-details"><span>{selectedMatch.mode==='ai'?'⚔ Combat contre l’IA':'♟ Combat PvP'}</span><span>Deck : {decks.find(d=>d.id===deckId)?.name??'Sélectionné'}</span></div><button type="button" className="arena-primary" disabled={busy} onClick={()=>void startMatch()}>{busy?'Lancement…':'Lancer le combat →'}</button><button type="button" className="arena-back-waiting" onClick={()=>setSelectedMatchId('')}>← Retour à l’arène</button>
      </div>:<>
        <div className="arena-match-head"><div><span className="combat-eyebrow">BATAILLE EN COURS · {selectedMatch.mode==='ai'?'VS IA':'PVP'}</span><h1>Tour {selectedMatch.turn_number}</h1></div><div className="arena-turn-pill">{selectedMatch.active_seat===1?'TON TOUR':'TOUR ADVERSE'} <span>●</span></div></div>
        <div className="arena-hud"><div className="arena-player"><div className="arena-avatar">YOU</div><div><b>Toi</b><small>{ownUnits.length} combattant(s)</small></div><strong>⚡ {ownPlayer?.energy??0}</strong></div><div className="arena-hud-center"><span>TOUR {selectedMatch.turn_number}</span><i/></div><div className="arena-player opponent"><div className="arena-avatar">CPU</div><div><b>{selectedMatch.mode==='ai'?'Adversaire IA':'Adversaire'}</b><small>{enemyUnits.length} combattant(s)</small></div><strong>⚡ {opponent?.energy??0}</strong></div></div>
        <div className="arena-battlefield">
          <div className="arena-side-label enemy-label">ADVERSAIRE <span>{opponent?.hand.length??0} cartes en main</span></div>
          {renderBoardRow('back',2)}{renderBoardRow('front',2)}
          <div className="arena-midline"><span>✦</span><b>ZONE DE COMBAT</b><div className={`arena-terrain-slot ${draggedCardId&&cardMap.get(draggedCardId)?.snapshot.genre==='Terrain'?'drop-ready':''}`} onClick={()=>{if(selectedCardId&&cardMap.get(selectedCardId)?.snapshot.genre==='Terrain')void playTerrain(selectedCardId);}} onDragOver={e=>{if(draggedCardId&&cardMap.get(draggedCardId)?.snapshot.genre==='Terrain'){e.preventDefault();e.dataTransfer.dropEffect='move';}}} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain')||draggedCardId;if(id&&cardMap.get(id)?.snapshot.genre==='Terrain')void playTerrain(id);setDraggedCardId('');}}>{terrain&&cardMap.get(terrain.match_card_id)?<><div className="arena-terrain-art">{cardMap.get(terrain.match_card_id)?.snapshot.image_url?<img src={cardMap.get(terrain.match_card_id)!.snapshot.image_url!} alt={cardMap.get(terrain.match_card_id)!.snapshot.name}/>:<span>◈</span>}</div><b>{cardMap.get(terrain.match_card_id)?.snapshot.name}</b><small>{terrain.owner_seat===1?'Ton terrain':'Terrain adverse'} · {terrain.remaining_turns} tours</small></>:<><b>＋ TERRAIN</b><small>Glisse une carte Terrain ici</small></>}</div><span>✦</span></div>
          {renderBoardRow('front',1)}{renderBoardRow('back',1)}
          <div className="arena-side-label friendly-label">TON TERRAIN <span>{ownPlayer?.draw_pile.length??0} cartes à piocher</span></div>
        </div>
        <div className="arena-hand-area"><div className="arena-hand-heading"><div><span className="combat-eyebrow">TES CARTES</span><h2>Main de combat <small>{handCards.length}</small></h2></div><div className="arena-hand-tools">{selectedMatch.turn_number===1&&!ownPlayer?.mulligan_used&&<button type="button" className="arena-mulligan" disabled={busy} onClick={()=>void mulligan()}>↻ Relancer ma main</button>}<div className="arena-energy">⚡ {ownPlayer?.energy??0} <small>ÉNERGIE</small></div></div></div>
          <div className="arena-hand-scroll">{handCards.map(c=><button type="button" key={c.id} draggable={selectedMatch.active_seat===1&&!busy} onDragStart={e=>{setDraggedCardId(c.id);e.dataTransfer.setData('text/plain',c.id);e.dataTransfer.effectAllowed='move';const ghost=e.currentTarget.cloneNode(true) as HTMLElement;ghost.style.position='fixed';ghost.style.top='-1000px';ghost.style.left='-1000px';ghost.style.width='185px';ghost.style.opacity='1';ghost.style.transform='none';document.body.appendChild(ghost);e.dataTransfer.setDragImage(ghost,92,115);requestAnimationFrame(()=>ghost.remove());}} onDragEnd={()=>setDraggedCardId('')} onClick={()=>{setSelectedCardId(selectedCardId===c.id?'':c.id);setDetailCardId(c.id);}} className={`arena-card ${selectedCardId===c.id?'chosen':''} ${draggedCardId===c.id?'dragging':''}`} disabled={busy||selectedMatch.active_seat!==1}>
            <div className="arena-card-cost">{c.snapshot.genre==='Personnage'&&ownUnits.length===0?'0':c.snapshot.energy_cost}</div><div className="arena-card-art">{c.snapshot.image_url?<img src={c.snapshot.image_url} alt=""/>:<span>✦</span>}</div><div className="arena-card-meta"><small>{c.snapshot.genre}</small><b>{c.snapshot.name}</b><div><span>⚔ {c.snapshot.attack??'—'}</span><span>♥ {c.snapshot.max_hp??'—'}</span></div></div><div className="arena-card-foot">GLISSER POUR JOUER</div>
          </button>)}</div>
          {selectedCardId&&<p className="arena-hint">Carte sélectionnée : {cardMap.get(selectedCardId)?.snapshot.name}. {cardMap.get(selectedCardId)?.snapshot.genre==='Objet'?'Clique sur un de tes personnages ou dépose l’objet dessus pour l’équiper (2 objets maximum).':'Clique sur une case libre ou glisse directement la carte sur le plateau.'}</p>}
        </div>
        <div className="arena-actions"><div className="arena-feedback">{error&&<p className="form-error">{error}</p>}{message&&<p className="form-success">{message}</p>}{!error&&!message&&<span>Choisis une carte ou sélectionne un combattant pour agir.</span>}</div><button type="button" className="arena-end-turn" disabled={busy||selectedMatch.active_seat!==1||selectedMatch.status!=='active'} onClick={()=>void runAction('end_turn')}>{busy?'Action…':'Terminer mon tour →'}</button></div>
        <div className="arena-quick-info"><span>Pioche : {ownPlayer?.draw_pile.length??0}</span><span>Défausse : {ownPlayer?.discard_pile.length??0}</span><span>Adversaire : {opponent?.draw_pile.length??0} cartes restantes</span></div>
      </>}
      {error&&!selectedMatch&&<p className="form-error">{error}</p>}
      {detailCardId&&cardMap.get(detailCardId)&&(()=>{const card=cardMap.get(detailCardId)!;const unit=units.find(u=>u.match_card_id===detailCardId);const isOwnUnit=unit?.owner_seat===1;return <div className="arena-card-modal-backdrop" role="presentation" onClick={()=>setDetailCardId('')}><section className="arena-card-modal" role="dialog" aria-modal="true" aria-label={`Carte ${card.snapshot.name}`} onClick={e=>e.stopPropagation()}><button type="button" className="arena-modal-close" onClick={()=>setDetailCardId('')}>×</button><div className="arena-modal-art">{card.snapshot.image_url?<img src={card.snapshot.image_url} alt={card.snapshot.name}/>:<span>✦</span>}</div><div className="arena-modal-details"><span className="combat-eyebrow">{card.snapshot.genre} · CARTE DE COMBAT</span><h2>{card.snapshot.name}</h2><div className="arena-modal-stats"><span>⚡ Coût <b>{card.snapshot.energy_cost}</b></span><span>♥ PV <b>{card.snapshot.max_hp??'—'}</b></span><span>⚔ Attaque <b>{card.snapshot.attack??'—'}</b></span><span>🛡 Défense <b>{card.snapshot.defense??'—'}</b></span><span>↔ Déplacement <b>{card.snapshot.move_cost??'—'}</b></span>{unit&&<span>PV actuels <b>{unit.current_hp}</b></span>}</div><h3>Attaques et compétences</h3>{(card.snapshot.skills??[]).length?<div className="arena-skills-list">{card.snapshot.skills.map((skill,index)=><article className="arena-modal-skill" key={skill.id}><div className="arena-skill-heading"><b>Compétence {index+1} · {skill.name}</b><span>{skill.energy_cost} ⚡</span></div><p>{skill.description||'Aucune description renseignée.'}</p><small>Temps de recharge : {skill.cooldown_turns} tour(s)</small></article>)}</div>:<p className="arena-modal-muted">Aucune compétence configurée pour ce personnage.</p>}{unit&&isOwnUnit&&<div className="arena-modal-actions"><b>Action de combat</b><span>Attaque normale : sélectionne ce personnage, puis clique directement sur un personnage adverse pour l’attaquer. Les compétences ci-dessus sont informatives pour le moment.</span></div>}<button type="button" className="arena-primary" onClick={()=>setDetailCardId('')}>Fermer</button></div></section></div>;})()}
      {selectedMatch?.status==='finished'&&<div className="arena-finished"><h2>Combat terminé</h2><p>Cette partie est terminée.</p><button className="arena-primary" onClick={()=>setSelectedMatchId('')} type="button">Retour à l’accueil de l’arène</button></div>}
    </div>
  </section>;
}
