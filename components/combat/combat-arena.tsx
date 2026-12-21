'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Deck = { id: string; name: string; slot: number; totalCards: number; characters: number; unconfigured: number; inactive: number; ready: boolean };
type MatchPlayer = {
  seat: number;
  user_id: string | null;
  is_ai: boolean;
  energy: number;
  hand: string[];
  draw_pile: string[];
};
type Match = {
  id: string;
  mode: 'ai' | 'pvp';
  status: 'waiting' | 'active' | 'finished' | 'cancelled';
  turn_number: number;
  active_seat: number;
  created_at: string;
  battle_match_players: MatchPlayer[];
};

const statusLabels: Record<Match['status'], string> = {
  waiting: 'En attente',
  active: 'En cours',
  finished: 'Terminée',
  cancelled: 'Annulée',
};

export function CombatArena() {
  const supabase = createClient();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [deckId, setDeckId] = useState('');
  const [mode, setMode] = useState<'ai' | 'pvp'>('ai');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    const [deckResult, entriesResult, cardsResult, definitionsResult, matchResult] = await Promise.all([
      supabase.from('battle_decks').select('id, name, slot').order('slot'),
      supabase.from('battle_deck_cards').select('deck_id, card_id, quantity'),
      supabase.from('cards').select('id, genre, is_active'),
      supabase.from('battle_card_definitions').select('card_id'),
      supabase
        .from('battle_matches')
        .select('id, mode, status, turn_number, active_seat, created_at, battle_match_players(seat, user_id, is_ai, energy, hand, draw_pile)')
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const failed = deckResult.error ?? entriesResult.error ?? cardsResult.error ?? definitionsResult.error ?? matchResult.error;
    if (failed) {
      setError(failed.message ?? 'Chargement impossible.');
      setLoading(false);
      return;
    }

    const cardById = new Map((cardsResult.data ?? []).map((card) => [card.id, card]));
    const configuredIds = new Set((definitionsResult.data ?? []).map((item) => item.card_id));
    const deckRows = (entriesResult.data ?? []) as { deck_id: string; card_id: string; quantity: number }[];
    const loadedDecks: Deck[] = ((deckResult.data ?? []) as Omit<Deck, 'totalCards' | 'characters' | 'unconfigured' | 'inactive' | 'ready'>[]).map((deck) => {
      const rows = deckRows.filter((entry) => entry.deck_id === deck.id);
      const totalCards = rows.reduce((sum, entry) => sum + entry.quantity, 0);
      const characters = rows.reduce((sum, entry) => sum + (cardById.get(entry.card_id)?.genre === 'Personnage' ? entry.quantity : 0), 0);
      const unconfigured = rows.reduce((sum, entry) => sum + (configuredIds.has(entry.card_id) ? 0 : entry.quantity), 0);
      const inactive = rows.reduce((sum, entry) => sum + (cardById.get(entry.card_id)?.is_active === false ? entry.quantity : 0), 0);
      return { ...deck, totalCards, characters, unconfigured, inactive, ready: totalCards === 20 && characters >= 6 && unconfigured === 0 && inactive === 0 };
    });
    setDecks(loadedDecks);
    setDeckId((current) => loadedDecks.some((deck) => deck.id === current) ? current : loadedDecks[0]?.id ?? '');
    setMatches((matchResult.data ?? []) as unknown as Match[]);
    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  async function createMatch() {
    if (!deckId || creating) return;
    setCreating(true);
    setError('');
    setMessage('');

    const { data, error: createError } = await supabase.rpc('create_battle_match', {
      p_deck_id: deckId,
      p_mode: mode,
    });

    if (createError) {
      setError(createError.message);
    } else {
      setMessage(`Partie créée : ${String(data).slice(0, 8)}…`);
      await loadData();
    }
    setCreating(false);
  }

  return (
    <section className="combat-arena">
      <div className="combat-arena-create">
        <div>
          <span className="combat-eyebrow">NOUVELLE PARTIE</span>
          <h2>Préparer un combat</h2>
          <p>Le deck est copié dans la partie au lancement. Les statistiques et compétences sont figées pour cette partie.</p>
        </div>

        <div className="combat-arena-controls">
          <label>
            Deck à utiliser
            <select value={deckId} onChange={(event) => setDeckId(event.target.value)} disabled={!decks.length}>
              {decks.map((deck) => <option key={deck.id} value={deck.id}>Emplacement {deck.slot} — {deck.name} ({deck.totalCards}/20)</option>)}
            </select>
          </label>
          <label>
            Mode
            <select value={mode} onChange={(event) => setMode(event.target.value as 'ai' | 'pvp')}>
              <option value="ai">Contre l'IA</option>
              <option value="pvp">Joueur contre joueur</option>
            </select>
          </label>
          <button type="button" className="button-primary" onClick={() => void createMatch()} disabled={!decks.find((deck) => deck.id === deckId)?.ready || creating || loading}>
            {creating ? 'Préparation...' : 'Créer la partie'}
          </button>
          {deckId && !decks.find((deck) => deck.id === deckId)?.ready && <p className="combat-arena-validation">Deck non prêt : il faut 20 cartes, au moins 6 personnages, aucune carte inactive et toutes les cartes configurées.</p>}
        </div>
      </div>

      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}

      <div className="combat-arena-list-head">
        <div>
          <span className="combat-eyebrow">HISTORIQUE</span>
          <h2>Parties récentes</h2>
        </div>
        <button type="button" className="button-secondary" onClick={() => void loadData()} disabled={loading}>Actualiser</button>
      </div>

      {loading ? <p>Chargement des parties...</p> : matches.length === 0 ? (
        <div className="combat-deck-empty">
          <h3>Aucune partie pour le moment</h3>
          <p>Crée une partie avec un deck complet et configuré pour initialiser son état.</p>
        </div>
      ) : (
        <div className="combat-arena-matches">
          {matches.map((match) => {
            const ownPlayer = match.battle_match_players?.find((player) => player.seat === 1);
            const opponent = match.battle_match_players?.find((player) => player.seat === 2);
            return (
              <article className="combat-arena-match" key={match.id}>
                <div className="combat-arena-match-main">
                  <strong>{match.mode === 'ai' ? 'Combat contre l’IA' : 'Combat PvP'}</strong>
                  <small>Partie {match.id.slice(0, 8)} · {new Date(match.created_at).toLocaleString('fr-FR')}</small>
                </div>
                <div className="combat-arena-match-stats">
                  <span>{statusLabels[match.status]}</span>
                  <span>Tour {match.turn_number}</span>
                  <span>{ownPlayer?.draw_pile?.length ?? 0} cartes en pioche</span>
                  <span>{ownPlayer?.hand?.length ?? 0} en main</span>
                  {opponent && <span>{opponent.is_ai ? 'IA' : 'Adversaire'} · {opponent.energy} énergie</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="combat-info-note">Le moteur initialise actuellement les parties et leurs decks figés. La résolution des actions, la pioche et le déroulement des tours seront activés dans les prochaines étapes.</p>
    </section>
  );
}
