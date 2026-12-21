'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Deck = {
  id: string;
  slot: number;
  name: string;
  user_id: string;
};

type DeckEntry = {
  deck_id: string;
  card_id: string;
  quantity: number;
};

type OwnedCard = {
  id: string;
  name: string;
  genre: 'Personnage' | 'Terrain' | 'Objet';
  rarity: string;
  image_url: string | null;
  is_active: boolean;
  owned_quantity: number;
  configured: boolean;
};

const CATEGORY_LIMITS = {
  Personnage: 9,
  Terrain: 3,
} as const;

export function CombatDeckBuilder() {
  const supabase = createClient();
  const [userId, setUserId] = useState('');
  const [decks, setDecks] = useState<Deck[]>([]);
  const [entries, setEntries] = useState<DeckEntry[]>([]);
  const [cards, setCards] = useState<OwnedCard[]>([]);
  const [activeDeckId, setActiveDeckId] = useState('');
  const [deckName, setDeckName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [activeCategory, setActiveCategory] = useState<'Tous' | 'Personnage' | 'Terrain' | 'Objet'>('Tous');
  const [cardSearch, setCardSearch] = useState('');

  const activeDeck = useMemo(
    () => decks.find((deck) => deck.id === activeDeckId) ?? null,
    [decks, activeDeckId]
  );

  const activeEntries = useMemo(
    () => entries.filter((entry) => entry.deck_id === activeDeckId),
    [entries, activeDeckId]
  );

  const deckCards = useMemo(
    () => activeEntries
      .map((entry) => {
        const card = cards.find((item) => item.id === entry.card_id);
        return card ? { ...card, quantity: entry.quantity } : null;
      })
      .filter((item): item is OwnedCard & { quantity: number } => item !== null),
    [activeEntries, cards]
  );

  const composition = useMemo(() => {
    const counts = { Personnage: 0, Terrain: 0, Objet: 0 };
    for (const entry of activeEntries) {
      const card = cards.find((item) => item.id === entry.card_id);
      if (card) counts[card.genre] += entry.quantity;
    }
    return {
      ...counts,
      total: counts.Personnage + counts.Terrain + counts.Objet,
      configured: deckCards.filter((card) => card.configured).reduce((sum, card) => sum + card.quantity, 0),
    };
  }, [activeEntries, cards, deckCards]);

  const isComplete = composition.total === 20;
  const hasMinimumCharacters = composition.Personnage >= 6;
  const hasValidCharacterCount = hasMinimumCharacters && composition.Personnage <= 9;
  const isConfigured = deckCards.length > 0 && deckCards.length === activeEntries.length && deckCards.every((card) => card.configured);
  const isRankedCopyValid = activeEntries.every((entry) => entry.quantity === 1);
  const isReady = isComplete && isConfigured && hasValidCharacterCount && composition.Terrain <= 3;

  async function loadData() {
    setLoading(true);
    setError('');

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      setError(authError?.message ?? 'Session introuvable.');
      setLoading(false);
      return;
    }

    const currentUserId = authData.user.id;
    setUserId(currentUserId);

    const [decksResult, ownedResult] = await Promise.all([
      supabase
        .from('battle_decks')
        .select('id, user_id, slot, name')
        .eq('user_id', currentUserId)
        .order('slot'),
      supabase
        .from('player_cards')
        .select('card_id, quantity')
        .eq('user_id', currentUserId)
        .gt('quantity', 0),
    ]);

    const firstError = decksResult.error ?? ownedResult.error;
    if (firstError) {
      setError(firstError.message);
      setLoading(false);
      return;
    }

    const loadedDecks = (decksResult.data ?? []) as Deck[];
    const ownedRows = ownedResult.data ?? [];
    const ownedQuantities = new Map<string, number>();
    for (const row of ownedRows) {
      ownedQuantities.set(row.card_id, (ownedQuantities.get(row.card_id) ?? 0) + row.quantity);
    }

    let loadedEntries: DeckEntry[] = [];
    if (loadedDecks.length > 0) {
      const entriesResult = await supabase
        .from('battle_deck_cards')
        .select('deck_id, card_id, quantity')
        .in('deck_id', loadedDecks.map((deck) => deck.id));

      if (entriesResult.error) {
        setError(entriesResult.error.message);
        setLoading(false);
        return;
      }
      loadedEntries = (entriesResult.data ?? []) as DeckEntry[];
    }

    const cardIds = [...new Set([
      ...ownedQuantities.keys(),
      ...loadedEntries.map((entry) => entry.card_id),
    ])];
    let loadedCards: OwnedCard[] = [];

    if (cardIds.length > 0) {
      const [cardsResult, definitionsResult] = await Promise.all([
        supabase
          .from('cards')
          .select('id, name, genre, rarity, image_url, is_active')
          .in('id', cardIds)
          .order('name'),
        supabase
          .from('battle_card_definitions')
          .select('card_id'),
      ]);

      if (cardsResult.error || definitionsResult.error) {
        setError(cardsResult.error?.message ?? definitionsResult.error?.message ?? 'Erreur de chargement.');
        setLoading(false);
        return;
      }

      const configuredIds = new Set((definitionsResult.data ?? []).map((item) => item.card_id));
      loadedCards = (cardsResult.data ?? []).map((card) => ({
        ...card,
        genre: card.genre as OwnedCard['genre'],
        owned_quantity: ownedQuantities.get(card.id) ?? 0,
        configured: configuredIds.has(card.id),
      }));
    }

    setDecks(loadedDecks);
    setEntries(loadedEntries);
    setCards(loadedCards);
    setActiveDeckId((current) =>
      current && loadedDecks.some((deck) => deck.id === current)
        ? current
        : loadedDecks[0]?.id ?? ''
    );
    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    setDeckName(activeDeck?.name ?? '');
  }, [activeDeck]);

  async function createDeck(slot: number) {
    if (!userId) return;
    setError('');
    setMessage('');
    setSaving(true);

    const { data, error: createError } = await supabase
      .from('battle_decks')
      .insert({
        user_id: userId,
        slot,
        name: `Deck ${slot}`,
      })
      .select('id, user_id, slot, name')
      .single();

    if (createError) {
      setError(createError.message);
    } else if (data) {
      setDecks((current) => [...current, data as Deck].sort((a, b) => a.slot - b.slot));
      setActiveDeckId(data.id);
      setMessage(`Deck ${slot} créé.`);
    }

    setSaving(false);
  }

  function changeQuantity(card: OwnedCard, delta: number) {
    if (!activeDeck) return;
    setError('');
    setMessage('');

    const currentEntry = activeEntries.find((entry) => entry.card_id === card.id);
    const currentQuantity = currentEntry?.quantity ?? 0;
    const nextQuantity = currentQuantity + delta;

    if (delta > 0) {
      if (composition.total >= 20) {
        setError('Ton deck contient déjà 20 cartes.');
        return;
      }
      if (nextQuantity > card.owned_quantity) {
        setError(`Tu ne possèdes pas assez d’exemplaires de « ${card.name} ».`);
        return;
      }
      if (card.genre === 'Personnage' && currentQuantity >= 1) {
        setError('Les personnages ne peuvent pas être en double.');
        return;
      }
      if (card.genre !== 'Objet' && composition[card.genre] >= CATEGORY_LIMITS[card.genre]) {
        setError(`Limite de ${CATEGORY_LIMITS[card.genre]} ${card.genre.toLowerCase()} atteinte.`);
        return;
      }
    }

    setEntries((current) => {
      const withoutCard = current.filter(
        (entry) => !(entry.deck_id === activeDeck.id && entry.card_id === card.id)
      );
      if (nextQuantity <= 0) return withoutCard;
      return [...withoutCard, { deck_id: activeDeck.id, card_id: card.id, quantity: nextQuantity }];
    });
  }

  async function saveDeck() {
    if (!activeDeck) return;
    setError('');
    setMessage('');
    setSaving(true);

    const cleanName = deckName.trim();
    if (!cleanName) {
      setError('Le deck doit avoir un nom.');
      setSaving(false);
      return;
    }

    const { error: nameError } = await supabase
      .from('battle_decks')
      .update({ name: cleanName, updated_at: new Date().toISOString() })
      .eq('id', activeDeck.id)
      .eq('user_id', userId);

    if (nameError) {
      setError(nameError.message);
      setSaving(false);
      return;
    }

    const currentCharacterCount = activeEntries.reduce((sum, entry) => {
      const card = cards.find((item) => item.id === entry.card_id);
      return sum + (card?.genre === 'Personnage' ? entry.quantity : 0);
    }, 0);
    const currentTotal = activeEntries.reduce((sum, entry) => sum + entry.quantity, 0);
    if (currentTotal === 20 && currentCharacterCount < 6) {
      setError('Un deck complet doit contenir au moins 6 personnages.');
      setSaving(false);
      return;
    }

    const payload = activeEntries.map((entry) => ({
      card_id: entry.card_id,
      quantity: entry.quantity,
    }));

    const { error: saveError } = await supabase.rpc('replace_battle_deck_cards', {
      p_deck_id: activeDeck.id,
      p_cards: payload,
    });

    if (saveError) {
      setError(saveError.message);
    } else {
      setDecks((current) => current.map((deck) =>
        deck.id === activeDeck.id ? { ...deck, name: cleanName } : deck
      ));
      setMessage('Deck enregistré. Les règles de composition ont été vérifiées par Supabase.');
      await loadData();
    }

    setSaving(false);
  }

  return (
    <section className="combat-deck-builder">
      <div className="combat-deck-heading">
        <div>
          <span className="combat-eyebrow">CONSTRUCTION DE DECK</span>
          <h2>Mes decks de combat</h2>
          <p>Trois emplacements sauvegardés. Les cartes ajoutées doivent appartenir à ta collection.</p>
        </div>
        <span className="combat-deck-total">{decks.length} / 3 decks</span>
      </div>

      <div className="combat-deck-slots">
        {[1, 2, 3].map((slot) => {
          const deck = decks.find((item) => item.slot === slot);
          return (
            <button
              type="button"
              key={slot}
              className={deck?.id === activeDeckId ? 'active' : ''}
              disabled={!deck && saving}
              onClick={() => deck ? setActiveDeckId(deck.id) : void createDeck(slot)}
            >
              <small>EMPLACEMENT {slot}</small>
              <strong>{deck?.name ?? (saving ? 'Création...' : '+ Créer un deck')}</strong>
              {deck && <span>{entries.filter((entry) => entry.deck_id === deck.id).reduce((sum, entry) => sum + entry.quantity, 0)} / 20 cartes</span>}
            </button>
          );
        })}
      </div>

      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}

      {loading ? (
        <p>Chargement de ta collection...</p>
      ) : !activeDeck ? (
        <div className="combat-deck-empty">
          <h3>Aucun deck créé</h3>
          <p>Choisis un emplacement ci-dessus pour créer ton premier deck.</p>
          {cards.length === 0 && <small>Les cartes apparaîtront ici lorsqu’elles seront présentes dans ta collection.</small>}
        </div>
      ) : (
        <>
          <div className="combat-deck-editor-head">
            <label>
              Nom du deck
              <input value={deckName} onChange={(event) => setDeckName(event.target.value)} maxLength={32} />
            </label>
            <div className="combat-deck-actions">
              <button type="button" className="button-primary" onClick={() => void saveDeck()} disabled={saving}>
                {saving ? 'Enregistrement...' : 'Enregistrer le deck'}
              </button>
            </div>
          </div>

          <div className="combat-deck-progress">
            <div className="combat-deck-progress-top">
              <strong>{composition.total} / 20 cartes</strong>
              <span>{isComplete ? 'Deck complet' : `${20 - composition.total} cartes restantes`}</span>
            </div>
            <div className="combat-deck-progress-track">
              <span style={{ width: `${Math.min(100, composition.total / 20 * 100)}%` }} />
            </div>
            <div className="combat-deck-counters">
              <span>Personnages <b>{composition.Personnage}/9</b></span>
              <span>Terrains <b>{composition.Terrain}/3</b></span>
              <span>Objets <b>{composition.Objet} · sans plafond</b></span>
            </div>
            <p className="combat-deck-rules-note">Un deck complet contient au moins 6 et au maximum 9 personnages. Les terrains sont limités à 3. Les objets n’ont pas de plafond propre : seule la limite globale de 20 cartes s’applique.</p>
          </div>

          <div className="combat-deck-columns">
            <div className="combat-deck-owned">
              <div className="combat-deck-section-title">
                <div>
                  <h3>Ma collection disponible</h3>
                  <p>Ajoute des cartes que tu possèdes. Les personnages sont limités à un exemplaire.</p>
                </div>
              </div>

              <div className="deck-card-toolbar">
                <div className="deck-category-tabs" role="tablist" aria-label="Catégorie de cartes">
                  {(['Tous', 'Personnage', 'Terrain', 'Objet'] as const).map((category) => (
                    <button type="button" role="tab" aria-selected={activeCategory === category}
                      className={activeCategory === category ? 'active' : ''} key={category}
                      onClick={() => setActiveCategory(category)}>
                      {category === 'Tous' ? 'Toutes' : category + 's'}
                      <span>{cards.filter((card) => card.owned_quantity > 0 && card.is_active && (category === 'Tous' || card.genre === category)).length}</span>
                    </button>
                  ))}
                </div>
                <input className="deck-card-search" type="search" value={cardSearch}
                  onChange={(event) => setCardSearch(event.target.value)}
                  placeholder="Rechercher une carte..." aria-label="Rechercher une carte" />
              </div>
              {cards.length === 0 ? (
                <p className="combat-deck-empty-note">Aucune carte disponible dans ta collection.</p>
              ) : (
                <div className="deck-card-grid">
                  {cards.filter((card) => card.owned_quantity > 0 && card.is_active)
                    .filter((card) => activeCategory === 'Tous' || card.genre === activeCategory)
                    .filter((card) => card.name.toLocaleLowerCase('fr').includes(cardSearch.trim().toLocaleLowerCase('fr')))
                    .map((card) => {
                      const entry = activeEntries.find((item) => item.card_id === card.id);
                      const quantity = entry?.quantity ?? 0;
                      const cannotAdd = composition.total >= 20 || quantity >= card.owned_quantity ||
                        (card.genre === 'Personnage' && quantity >= 1) ||
                        (card.genre !== 'Objet' && composition[card.genre] >= CATEGORY_LIMITS[card.genre]);
                      return (
                        <article className={`deck-card-tile ${quantity > 0 ? 'in-deck' : ''}`} key={card.id}>
                          <div className="deck-card-art">
                            {card.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={card.image_url} alt="" loading="lazy" />
                            ) : <span>{card.genre === 'Personnage' ? '♟' : card.genre === 'Terrain' ? '⌂' : '✦'}</span>}
                            {quantity > 0 && <b className="deck-card-quantity-badge">×{quantity}</b>}
                          </div>
                          <div className="deck-card-tile-info">
                            <strong title={card.name}>{card.name}</strong>
                            <small>{card.genre} · {card.rarity}</small>
                            <small>Possédées : {card.owned_quantity}</small>
                            {!card.configured && <em>Stats à configurer</em>}
                          </div>
                          <div className="deck-card-tile-actions">
                            <button type="button" onClick={() => changeQuantity(card, -1)} disabled={quantity === 0} aria-label={`Retirer ${card.name}`}>−</button>
                            <b>{quantity}</b>
                            <button type="button" onClick={() => changeQuantity(card, 1)} disabled={cannotAdd} aria-label={`Ajouter ${card.name}`}>+</button>
                          </div>
                        </article>
                      );
                    })}
                </div>
              )}
            </div>

            <aside className="combat-deck-summary">
              <h3>Contenu du deck</h3>
              {deckCards.length === 0 ? (
                <p className="combat-deck-empty-note">Ton deck est vide pour le moment.</p>
              ) : (
                <div className="combat-deck-selected-list">
                  {deckCards.map((card) => (
                    <article key={card.id}>
                      <div>
                        <strong>{card.name}</strong>
                        <small>{card.genre} · {card.rarity}{!card.is_active ? ' · inactive' : card.owned_quantity < card.quantity ? ' · quantité manquante' : ''}</small>
                      </div>
                      <span>×{card.quantity}</span>
                      <button type="button" aria-label={`Retirer ${card.name}`} onClick={() => changeQuantity(card, -1)}>Retirer</button>
                    </article>
                  ))}
                </div>
              )}

              <div className="combat-deck-validation">
                <h4>Validation</h4>
                <small className="combat-deck-ultimate-note">La carte ultime est équipée séparément du deck de 20 cartes ; son type devra être identifié dans les données de cartes avant de l’ajouter ici.</small>
                <p className={isComplete ? 'valid' : ''}>{isComplete ? '✓' : '○'} 20 cartes dans le deck</p>
                <p className={hasMinimumCharacters ? 'valid' : 'invalid'}>{hasMinimumCharacters ? '✓' : '✕'} Minimum 6 personnages</p>
                <p className={composition.Personnage <= 9 ? 'valid' : 'invalid'}>{composition.Personnage <= 9 ? '✓' : '✕'} Maximum 9 personnages, sans doublons</p>
                <p className={composition.Terrain <= 3 ? 'valid' : 'invalid'}>{composition.Terrain <= 3 ? '✓' : '✕'} Maximum 3 terrains</p>
                <p className="valid">✓ Objets sans limite spécifique (dans la limite des 20 cartes)</p>
                <p className={isConfigured ? 'valid' : ''}>{isConfigured ? '✓' : '○'} Toutes les cartes ont leurs données de combat</p>
                <p className={isRankedCopyValid ? 'valid' : ''}>{isRankedCopyValid ? '✓' : '○'} Règle classée : un exemplaire par carte</p>
                <div className={isReady ? 'combat-deck-ready' : 'combat-deck-draft'}>
                  {isReady ? 'Deck complet et configuré' : 'Deck en construction'}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
