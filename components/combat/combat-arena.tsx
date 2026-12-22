'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Deck = { id: string; name: string; slot: number; totalCards: number; characters: number; unconfigured: number; inactive: number; ready: boolean };
type Player = { id: string; seat: number; user_id: string | null; is_ai: boolean; energy: number; hand: string[]; draw_pile: string[]; discard_pile: string[]; turn_count: number };
type Match = { id: string; mode: 'ai' | 'pvp'; status: 'waiting' | 'active' | 'finished' | 'cancelled'; turn_number: number; active_seat: number; created_at: string };
type MatchCard = { id: string; owner_seat: number; snapshot: { name: string; genre: string; image_url: string | null; max_hp: number | null; attack: number | null; defense: number | null; energy_cost: number; move_cost: number | null; skills: {id:string;name:string;description:string;energy_cost:number;cooldown_turns:number;effects:unknown[]}[] } };
type Unit = { id: string; owner_seat: number; match_card_id: string; row_position: 'front'|'back'; column_position: number; current_hp: number; shield: number; has_acted: boolean; has_moved: boolean };

const statusLabels: Record<Match['status'], string> = { waiting: 'En attente', active: 'En cours', finished: 'Terminée', cancelled: 'Annulée' };

export function CombatArena() {
  const supabase = createClient();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [cards, setCards] = useState<MatchCard[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [deckId, setDeckId] = useState('');
  const [mode, setMode] = useState<'ai'|'pvp'>('ai');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [selectedCardId, setSelectedCardId] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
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
    const nextId=keepMatch && list.some(m=>m.id===selectedMatchId)?selectedMatchId:list.find(m=>m.status==='active')?.id??list[0]?.id??'';
    setSelectedMatchId(nextId);
    setLoading(false);
  }

  async function loadMatch(id: string) {
    if (!id) { setPlayers([]);setCards([]);setUnits([]);return; }
    const [p,c,u]=await Promise.all([
      supabase.from('battle_match_players').select('id,seat,user_id,is_ai,energy,hand,draw_pile,discard_pile,turn_count').eq('match_id',id).order('seat'),
      supabase.from('battle_match_cards').select('id,owner_seat,snapshot').eq('match_id',id),
      supabase.from('battle_match_units').select('id,owner_seat,match_card_id,row_position,column_position,current_hp,shield,has_acted,has_moved').eq('match_id',id),
    ]);
    const failed=p.error??c.error??u.error;
    if(failed){setError(failed.message);return;}
    setPlayers((p.data??[]) as Player[]);setCards((c.data??[]) as MatchCard[]);setUnits((u.data??[]) as Unit[]);
  }

  useEffect(()=>{void loadData(false);},[]);
  useEffect(()=>{if(selectedMatchId)void loadMatch(selectedMatchId);},[selectedMatchId]);

  async function runAction(action: string,payload:Record<string,unknown>={}) {
    if(!selectedMatchId||busy)return;
    setBusy(true);setError('');setMessage('');
    const {error:actionError}=await supabase.rpc('perform_battle_action',{p_match_id:selectedMatchId,p_action:action,p_payload:payload});
    if(actionError)setError(actionError.message);
    else {setMessage(action==='end_turn' && selectedMatch?.mode==='ai' ? 'Ton tour est terminé : l’IA a joué automatiquement.' : 'Action effectuée.');await loadMatch(selectedMatchId);await loadData(true);}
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
    <div className="combat-board-row" key={seat+'-'+row}>
      <strong>{seat===1?'Toi':'Adversaire'} · {row==='front'?'Première ligne':'Deuxième ligne'}</strong>
      <div className="combat-board-slots">
        {[1,2,3].map(col=>{
          const unit=units.find(u=>u.owner_seat===seat&&u.row_position===row&&u.column_position===col);
          const card=unit?cardMap.get(unit.match_card_id):null;
          return <button type="button" key={col} className={`combat-board-slot ${unit?(seat===1?'friendly':'enemy'):''} ${selectedUnitId===unit?.id?'selected':''}`} disabled={busy||!selectedMatch||selectedMatch.status!=='active'} onClick={()=>{
            if(unit&&seat===1)setSelectedUnitId(unit.id);
            else if(unit&&seat===2)void attack(unit);
            else if(seat===1&&selectedUnitId)void move(row,col);
          }}>
            {unit&&card?<><b>{card.snapshot.name}</b><span>PV {unit.current_hp}/{card.snapshot.max_hp}</span><span>ATQ {card.snapshot.attack} · DEF {card.snapshot.defense}</span>{unit.shield>0&&<span>Bouclier {unit.shield}</span>}{unit.has_acted&&<small>A déjà attaqué</small>}</>:<span>Case {col} · vide</span>}
          </button>;
        })}
      </div>
    </div>
  );

  return <section className="combat-arena">
    <div className="combat-arena-create">
      <div><span className="combat-eyebrow">NOUVELLE PARTIE</span><h2>Préparer un combat</h2><p>Les decks et statistiques sont copiés dans la partie. Main initiale : 4 cartes.</p></div>
      <div className="combat-arena-controls">
        <label>Deck à utiliser<select value={deckId} onChange={e=>setDeckId(e.target.value)} disabled={!decks.length}>{decks.map(d=><option key={d.id} value={d.id}>Emplacement {d.slot} — {d.name} ({d.totalCards}/20)</option>)}</select></label>
        <label>Mode<select value={mode} onChange={e=>setMode(e.target.value as 'ai'|'pvp')}><option value="ai">Contre l’IA</option><option value="pvp">Joueur contre joueur</option></select></label>
        <button type="button" className="button-primary" onClick={()=>void createMatch()} disabled={!decks.find(d=>d.id===deckId)?.ready||busy||loading}>{busy?'Préparation…':'Créer la partie'}</button>
        {deckId && !decks.find(d => d.id === deckId)?.ready && (() => {
          const selectedDeck = decks.find(d => d.id === deckId);
          if (!selectedDeck) return null;
          const reasons = [
            selectedDeck.totalCards !== 20 ? `${selectedDeck.totalCards}/20 cartes` : null,
            selectedDeck.characters < 6 ? `${selectedDeck.characters}/6 personnages minimum` : null,
            selectedDeck.unconfigured > 0 ? `${selectedDeck.unconfigured} carte(s) sans configuration de combat` : null,
            selectedDeck.inactive > 0 ? `${selectedDeck.inactive} carte(s) désactivée(s)` : null,
          ].filter(Boolean);
          return <p className="combat-arena-validation">Deck non prêt : {reasons.join(' · ')}.</p>;
        })()}
      </div>
    </div>
    {error&&<p className="form-error">{error}</p>}{message&&<p className="form-success">{message}</p>}
    <div className="combat-arena-list-head"><div><span className="combat-eyebrow">PARTIES</span><h2>Parties récentes</h2></div><button type="button" className="button-secondary" onClick={()=>void loadData()} disabled={loading}>Actualiser</button></div>
    {loading?<p>Chargement…</p>:matches.length===0?<div className="combat-deck-empty"><h3>Aucune partie</h3><p>Crée une partie avec un deck complet et configuré.</p></div>:<div className="combat-arena-matches">{matches.map(m=><button type="button" className={`combat-arena-match ${selectedMatchId===m.id?'selected':''}`} key={m.id} onClick={()=>setSelectedMatchId(m.id)}><div className="combat-arena-match-main"><strong>{m.mode==='ai'?'Combat contre l’IA':'Combat PvP'}</strong><small>Partie {m.id.slice(0,8)} · {new Date(m.created_at).toLocaleString('fr-FR')}</small></div><div className="combat-arena-match-stats"><span>{statusLabels[m.status]}</span><span>Tour {m.turn_number}</span></div></button>)}</div>}
    {selectedMatch&&<div className="combat-live-match">
      <div className="combat-arena-list-head"><div><span className="combat-eyebrow">COMBAT SÉLECTIONNÉ</span><h2>Tour {selectedMatch.turn_number} · {selectedMatch.active_seat===1?'À toi de jouer':'Tour adverse'}</h2></div>
      {selectedMatch.status==='waiting'?<button className="button-primary" type="button" disabled={busy} onClick={()=>void startMatch()}>{busy?'Lancement…':'Lancer le combat'}</button>:selectedMatch.status==='active'?<button className="button-primary" type="button" disabled={busy||selectedMatch.active_seat!==1} onClick={()=>void runAction('end_turn')}>Terminer mon tour</button>:<span>{statusLabels[selectedMatch.status]}</span>}</div>
      <div className="combat-live-stats"><span>Ton énergie : <b>{ownPlayer?.energy??0}</b></span><span>Pioche : <b>{ownPlayer?.draw_pile.length??0}</b></span><span>Main : <b>{ownPlayer?.hand.length??0}</b></span><span>Énergie adverse : <b>{opponent?.energy??0}</b></span></div>
      {renderBoardRow('back',2)}{renderBoardRow('front',2)}{renderBoardRow('front',1)}{renderBoardRow('back',1)}
      <div className="combat-hand"><h3>Ta main</h3><div className="combat-hand-cards">{handCards.map(c=><button type="button" key={c.id} className={`combat-hand-card ${selectedCardId===c.id?'selected':''}`} onClick={()=>setSelectedCardId(c.id)} disabled={busy||selectedMatch.status!=='active'||selectedMatch.active_seat!==1}><b>{c.snapshot.name}</b><span>{c.snapshot.genre} · {c.snapshot.energy_cost} énergie</span></button>)}</div>
        {selectedCardId&&<div className="combat-summon-controls"><span>Placer {cardMap.get(selectedCardId)?.snapshot.name} :</span>{(['front','back'] as const).map(row=>[1,2,3].map(col=><button type="button" className="button-secondary" key={row+col} disabled={busy||units.some(u=>u.owner_seat===1&&u.row_position===row&&u.column_position===col)} onClick={()=>void summon(selectedCardId,row,col)}>{row==='front'?'Avant':'Arrière'} {col}</button>))}</div>}
      </div>
      <p className="combat-info-note">Sélectionne un personnage allié puis une case vide pour le déplacer, ou un ennemi pour l’attaquer. La deuxième ligne ennemie reste protégée tant que sa première ligne contient un personnage. En mode IA, l’adversaire joue automatiquement après ton tour.</p>
    </div>}
  </section>;
}
