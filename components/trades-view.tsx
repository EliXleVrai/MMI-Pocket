
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type Player = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

type TradeCard = {
  id: string;
  name: string;
  image_url: string | null;
  rarity: string;
  card_number: number | null;
  buyback_price: number;
};

type OwnedCard = TradeCard & {
  quantity: number;
};

type TradeItem = {
  id: string;
  trade_id: string;
  owner_id: string;
  card_id: string;
  quantity: number;
  card: TradeCard | null;
};

type Trade = {
  id: string;
  proposer_id: string;
  recipient_id: string;
  status: string;
  proposer_coins: number;
  recipient_coins: number;
  offer_by: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  expired_at: string | null;
  items: TradeItem[];
  proposer_username: string;
  proposer_display_name: string | null;
  proposer_avatar_url: string | null;
  recipient_username: string;
  recipient_display_name: string | null;
  recipient_avatar_url: string | null;
};

type Props = {
  currentUserId: string;
  players: Player[];
  cards: TradeCard[];
  ownedCards: OwnedCard[];
  initialTrades: Trade[];
};

type DraftItem = {
  card_id: string;
  quantity: number;
};

const rarityLabels: Record<string, string> = {
  common: 'Commune',
  uncommon: 'Peu commune',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
};

function PlayerAvatar({
  url,
  name,
}: {
  url: string | null;
  name: string;
}) {
  return (
    <span
      className="trade-player-avatar"
      style={{
        width: 42,
        height: 42,
        minWidth: 42,
        borderRadius: '50%',
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#25283a',
        color: '#fff',
        fontWeight: 700,
      }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`Photo de ${name}`}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

function formatNumber(value: number) {
  return Number(value || 0).toLocaleString('fr-FR');
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function getPlayerName(username: string, displayName: string | null) {
  return displayName || username || 'Joueur';
}

function getTradeStatus(trade: Trade) {
  if (trade.status === 'accepted') return 'accepted';
  if (trade.status === 'declined') return 'declined';

  if (
    trade.status === 'cancelled' ||
    new Date(trade.expires_at).getTime() <= Date.now()
  ) {
    return 'expired';
  }

  return 'pending';
}

export function TradesView({
  currentUserId,
  players,
  cards,
  ownedCards,
  initialTrades,
}: Props) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [trades, setTrades] = useState(initialTrades);
  const [activeTab, setActiveTab] = useState<
    'all' | 'incoming' | 'outgoing'
  >('all');

  const [showNewTrade, setShowNewTrade] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState('');

  const [cardSearch, setCardSearch] = useState('');
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [draftCoins, setDraftCoins] = useState(0);

  const [requestSearch, setRequestSearch] = useState('');
  const [requestedItems, setRequestedItems] = useState<DraftItem[]>([]);
  const [requestedCoins, setRequestedCoins] = useState(0);
  const [recipientInventory, setRecipientInventory] = useState<DraftItem[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(false);

  const [activeTradeId, setActiveTradeId] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setTrades(initialTrades);
  }, [initialTrades]);

  useEffect(() => {
    let cancelled = false;

    async function loadRecipientInventory() {
      setRecipientInventory([]);
      setRequestedItems([]);

      if (!selectedPlayer) {
        setLoadingInventory(false);
        return;
      }

      setLoadingInventory(true);
      setErrorMessage('');

      const { data, error } = await supabase.rpc(
        'get_player_trade_inventory',
        {
          p_player_id: selectedPlayer,
        }
      );

      if (cancelled) return;

      if (error) {
        setErrorMessage(
          `Impossible de récupérer la collection du joueur : ${error.message}`
        );
        setLoadingInventory(false);
        return;
      }

      setRecipientInventory(
        (data ?? []).map(
          (item: { card_id: string; quantity: number }) => ({
            card_id: item.card_id,
            quantity: item.quantity,
          })
        )
      );

      setLoadingInventory(false);
    }

    void loadRecipientInventory();

    return () => {
      cancelled = true;
    };
  }, [selectedPlayer, supabase]);

  useEffect(() => {
    let refreshTimeout: ReturnType<typeof setTimeout> | null = null;

    function scheduleRefresh() {
      if (refreshTimeout) clearTimeout(refreshTimeout);

      refreshTimeout = setTimeout(() => {
        router.refresh();
      }, 300);
    }

    const channel = supabase
      .channel(`trades-realtime-${currentUserId}`)
      // Ne suivre que les échanges auxquels le joueur participe.
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trades',
          filter: `proposer_id=eq.${currentUserId}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trades',
          filter: `recipient_id=eq.${currentUserId}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'player_cards',
          filter: `user_id=eq.${currentUserId}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'player_wallets',
          filter: `user_id=eq.${currentUserId}`,
        },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (refreshTimeout) clearTimeout(refreshTimeout);
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentUserId, router]);

  const ownedMap = useMemo(() => {
    return new Map(
      ownedCards.map((card) => [card.id, card])
    );
  }, [ownedCards]);

  const availablePlayers = useMemo(() => {
    return players
      .filter((player) => player.user_id !== currentUserId)
      .sort((a, b) =>
        getPlayerName(a.username, a.display_name).localeCompare(
          getPlayerName(b.username, b.display_name),
          'fr'
        )
      );
  }, [players, currentUserId]);

  const filteredCards = useMemo(() => {
    return ownedCards.filter(
      (card) =>
        card.quantity > 0 &&
        card.name.toLowerCase().includes(cardSearch.toLowerCase())
    );
  }, [ownedCards, cardSearch]);

  const draftTotal = draftItems.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const requestedTotal = requestedItems.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const combinedTotal = draftTotal + requestedTotal;

  const draftValue = draftItems.reduce((total, item) => {
    const card = cards.find((entry) => entry.id === item.card_id);
    return total + (card?.buyback_price ?? 0) * item.quantity;
  }, 0);

  const requestedValue = requestedItems.reduce((total, item) => {
    const card = cards.find((entry) => entry.id === item.card_id);
    return total + (card?.buyback_price ?? 0) * item.quantity;
  }, 0);

  const filteredRequestedCards = recipientInventory
    .map((item) => ({
      ...item,
      card: cards.find((card) => card.id === item.card_id),
    }))
    .filter(
      (item) =>
        item.card &&
        item.card.name.toLowerCase().includes(requestSearch.toLowerCase())
    );

  // L'écran Échanges ne conserve que les demandes encore actives.
  // Les échanges terminés, refusés ou expirés ne polluent plus la liste.
  const visibleTrades = trades
    .filter((trade) => getTradeStatus(trade) === 'pending')
    .filter((trade) => {
      if (activeTab === 'incoming') {
        return trade.recipient_id === currentUserId;
      }

      if (activeTab === 'outgoing') {
        return trade.proposer_id === currentUserId;
      }

      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.updated_at).getTime() -
        new Date(a.updated_at).getTime()
    );

  function getTradePlayer(trade: Trade) {
    const isProposer = trade.proposer_id === currentUserId;

    return isProposer
      ? getPlayerName(
          trade.recipient_username,
          trade.recipient_display_name
        )
      : getPlayerName(
          trade.proposer_username,
          trade.proposer_display_name
        );
  }

  function getSideValue(trade: Trade, ownerId: string) {
    const cardValue = trade.items
      .filter((item) => item.owner_id === ownerId)
      .reduce(
        (total, item) =>
          total +
          (item.card?.buyback_price ?? 0) * item.quantity,
        0
      );

    const coins =
      ownerId === trade.proposer_id
        ? trade.proposer_coins
        : trade.recipient_coins;

    return cardValue + coins;
  }

  function addCard(card: OwnedCard, includeRequested = false) {
    const existing = draftItems.find(
      (item) => item.card_id === card.id
    );

    const total = includeRequested ? combinedTotal : draftTotal;

    if (existing) {
      if (
        existing.quantity >= card.quantity ||
        total >= 20
      ) {
        return;
      }

      setDraftItems((previous) =>
        previous.map((item) =>
          item.card_id === card.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      );

      return;
    }

    if (total >= 20) return;

    setDraftItems((previous) => [
      ...previous,
      { card_id: card.id, quantity: 1 },
    ]);
  }

  function changeCardQuantity(
    cardId: string,
    quantity: number,
    includeRequested = false
  ) {
    const card = ownedMap.get(cardId);
    if (!card) return;

    const otherTotal = draftItems
      .filter((item) => item.card_id !== cardId)
      .reduce((total, item) => total + item.quantity, 0);

    const maximum = Math.min(
      card.quantity,
      20 - otherTotal - (includeRequested ? requestedTotal : 0)
    );

    const safeQuantity = Math.max(0, Math.min(maximum, quantity));

    if (safeQuantity === 0) {
      setDraftItems((previous) =>
        previous.filter((item) => item.card_id !== cardId)
      );
      return;
    }

    setDraftItems((previous) =>
      previous.map((item) =>
        item.card_id === cardId
          ? { ...item, quantity: safeQuantity }
          : item
      )
    );
  }

  function addRequestedCard(item: DraftItem) {
    const existing = requestedItems.find(
      (entry) => entry.card_id === item.card_id
    );

    if (combinedTotal >= 20) return;

    if (existing) {
      if (existing.quantity >= item.quantity) return;

      setRequestedItems((previous) =>
        previous.map((entry) =>
          entry.card_id === item.card_id
            ? { ...entry, quantity: entry.quantity + 1 }
            : entry
        )
      );

      return;
    }

    setRequestedItems((previous) => [
      ...previous,
      { card_id: item.card_id, quantity: 1 },
    ]);
  }

  function changeRequestedQuantity(cardId: string, quantity: number) {
    const available = recipientInventory.find(
      (item) => item.card_id === cardId
    );

    if (!available) return;

    const otherTotal = requestedItems
      .filter((item) => item.card_id !== cardId)
      .reduce((total, item) => total + item.quantity, 0);

    const maximum = Math.min(
      available.quantity,
      20 - draftTotal - otherTotal
    );

    const safeQuantity = Math.max(
      0,
      Math.min(maximum, quantity)
    );

    if (safeQuantity === 0) {
      setRequestedItems((previous) =>
        previous.filter((item) => item.card_id !== cardId)
      );
      return;
    }

    setRequestedItems((previous) =>
      previous.map((item) =>
        item.card_id === cardId
          ? { ...item, quantity: safeQuantity }
          : item
      )
    );
  }

  function resetDraft() {
    setDraftItems([]);
    setDraftCoins(0);
    setRequestedItems([]);
    setRequestedCoins(0);
    setCardSearch('');
    setRequestSearch('');
  }

  function closeNewTrade() {
    if (loading) return;

    setShowNewTrade(false);
    setSelectedPlayer('');
    setRecipientInventory([]);
    resetDraft();
    setErrorMessage('');
  }

  async function createTrade() {
    if (!selectedPlayer) {
      setErrorMessage('Choisis un joueur.');
      return;
    }

    if (
      combinedTotal > 20 ||
      draftCoins < 0 ||
      draftCoins > 1000 ||
      requestedCoins < 0 ||
      requestedCoins > 1000
    ) {
      setErrorMessage('Ton échange dépasse les limites autorisées.');
      return;
    }

    if (
      draftTotal === 0 &&
      draftCoins === 0 &&
      requestedTotal === 0 &&
      requestedCoins === 0
    ) {
      setErrorMessage(
        'Ajoute au moins une carte ou des pièces dans ton échange.'
      );
      return;
    }

    setLoading('create');
    setErrorMessage('');
    setMessage('');

    const { error } = await supabase.rpc('create_trade', {
      p_recipient_id: selectedPlayer,
      p_proposer_items: draftItems,
      p_proposer_coins: draftCoins,
      p_recipient_items: requestedItems,
      p_recipient_coins: requestedCoins,
    });

    setLoading(null);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setMessage('Ta demande d’échange a bien été envoyée !');
    setShowNewTrade(false);
    setSelectedPlayer('');
    setRecipientInventory([]);
    resetDraft();
    
  }

  async function counterOffer(trade: Trade) {
    if (draftTotal > 20 || draftCoins < 0 || draftCoins > 1000) {
      setErrorMessage('Ton offre dépasse les limites autorisées.');
      return;
    }

    if (draftTotal === 0 && draftCoins === 0) {
      setErrorMessage('Ajoute au moins une carte ou des pièces.');
      return;
    }

    setLoading(trade.id);
    setErrorMessage('');
    setMessage('');

    const { error } = await supabase.rpc('counter_offer_trade', {
      p_trade_id: trade.id,
      p_items: draftItems,
      p_coins: draftCoins,
    });

    setLoading(null);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setMessage('Ta contre-offre a bien été envoyée !');
    setActiveTradeId(null);
    resetDraft();
    
  }

  async function acceptTrade(trade: Trade) {
    setLoading(trade.id);
    setErrorMessage('');
    setMessage('');

    const { error } = await supabase.rpc('accept_trade', {
      p_trade_id: trade.id,
    });

    setLoading(null);

    if (error) {
      setErrorMessage(error.message);
      
      return;
    }

    setMessage(
      'Échange accepté ! Les cartes et les pièces ont été transférées.'
    );
    
  }

  async function declineTrade(trade: Trade) {
    setLoading(trade.id);
    setErrorMessage('');
    setMessage('');

    const { error } = await supabase.rpc('decline_trade', {
      p_trade_id: trade.id,
    });

    setLoading(null);

    if (error) {
      setErrorMessage(error.message);
      
      return;
    }

    setMessage('La demande a été refusée.');
    
  }

  function renderDraftEditor(
    onSubmit: () => void,
    submitLabel: string,
    includeRequested = false
  ) {
    const totalDisplayed = includeRequested
      ? combinedTotal
      : draftTotal;

    const valueDisplayed = draftValue + draftCoins;

    return (
      <div className="trade-editor">
        <div className="trade-editor-heading">
          <div>
            <h3>Ta proposition</h3>
            <p>
              Sélectionne les cartes et les pièces que tu souhaites proposer.
            </p>
          </div>
          <span>{totalDisplayed} / 20 cartes</span>
        </div>

        <input
          className="trade-search"
          type="search"
          placeholder="Rechercher une carte..."
          value={cardSearch}
          onChange={(event) => setCardSearch(event.target.value)}
        />

        <div className="trade-card-picker">
          {filteredCards.length === 0 ? (
            <p className="trade-muted">
              Aucune carte disponible dans ta collection.
            </p>
          ) : (
            filteredCards.map((card) => {
              const selected = draftItems.find(
                (item) => item.card_id === card.id
              );

              return (
                <button
                  type="button"
                  key={card.id}
                  className={`trade-picker-card ${
                    selected ? 'selected' : ''
                  }`}
                  onClick={() => addCard(card, includeRequested)}
                  disabled={
                    !selected &&
                    (totalDisplayed >= 20 || card.quantity <= 0)
                  }
                >
                  <div className="trade-picker-image">
                    {card.image_url ? (
                      <img src={card.image_url} alt={card.name} />
                    ) : (
                      <span>🃏</span>
                    )}

                    {selected && (
                      <span className="trade-picker-quantity">
                        {selected.quantity}
                      </span>
                    )}
                  </div>

                  <strong>{card.name}</strong>
                  <small>{card.quantity} possédée(s)</small>
                </button>
              );
            })
          )}
        </div>

        {draftItems.length > 0 && (
          <div className="trade-draft-selected">
            <h4>Cartes sélectionnées</h4>

            {draftItems.map((item) => {
              const card = ownedMap.get(item.card_id);
              if (!card) return null;

              return (
                <div className="trade-draft-row" key={item.card_id}>
                  <span>{card.name}</span>

                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        changeCardQuantity(
                          item.card_id,
                          item.quantity - 1,
                          includeRequested
                        )
                      }
                    >
                      −
                    </button>

                    <strong>{item.quantity}</strong>

                    <button
                      type="button"
                      onClick={() =>
                        changeCardQuantity(
                          item.card_id,
                          item.quantity + 1,
                          includeRequested
                        )
                      }
                      disabled={
                        item.quantity >= card.quantity ||
                        totalDisplayed >= 20
                      }
                    >
                      +
                    </button>

                    <button
                      type="button"
                      className="trade-remove-card"
                      onClick={() =>
                        changeCardQuantity(
                          item.card_id,
                          0,
                          includeRequested
                        )
                      }
                      aria-label={`Retirer ${card.name}`}
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {includeRequested && (
          <div className="trade-request-editor">
            <div className="trade-editor-heading">
              <div>
                <h3>Ce que tu demandes</h3>
                <p>
                  Choisis les cartes que tu souhaites recevoir du joueur.
                </p>
              </div>

              <span>{requestedTotal} exemplaire(s)</span>
            </div>

            {loadingInventory ? (
              <p className="trade-muted">
                Chargement de sa collection...
              </p>
            ) : recipientInventory.length === 0 ? (
              <p className="trade-muted">
                Ce joueur ne possède aucune carte disponible.
              </p>
            ) : (
              <>
                <input
                  className="trade-search"
                  type="search"
                  placeholder="Rechercher une carte à demander..."
                  value={requestSearch}
                  onChange={(event) =>
                    setRequestSearch(event.target.value)
                  }
                />

                <div className="trade-card-picker">
                  {filteredRequestedCards.length === 0 ? (
                    <p className="trade-muted">
                      Aucune carte trouvée.
                    </p>
                  ) : (
                    filteredRequestedCards.map((item) => {
                      if (!item.card) return null;

                      const selected = requestedItems.find(
                        (entry) => entry.card_id === item.card_id
                      );

                      return (
                        <button
                          type="button"
                          key={item.card_id}
                          className={`trade-picker-card ${
                            selected ? 'selected' : ''
                          }`}
                          onClick={() => addRequestedCard(item)}
                          disabled={
                            !selected &&
                            (combinedTotal >= 20 || item.quantity <= 0)
                          }
                        >
                          <div className="trade-picker-image">
                            {item.card.image_url ? (
                              <img
                                src={item.card.image_url}
                                alt={item.card.name}
                              />
                            ) : (
                              <span>🃏</span>
                            )}

                            {selected && (
                              <span className="trade-picker-quantity">
                                {selected.quantity}
                              </span>
                            )}
                          </div>

                          <strong>{item.card.name}</strong>
                          <small>
                            {item.quantity} possédée(s) par le joueur
                          </small>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {requestedItems.length > 0 && (
              <div className="trade-draft-selected">
                <h4>Cartes demandées</h4>

                {requestedItems.map((item) => {
                  const card = cards.find(
                    (entry) => entry.id === item.card_id
                  );

                  return (
                    <div className="trade-draft-row" key={item.card_id}>
                      <span>{card?.name ?? 'Carte inconnue'}</span>

                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            changeRequestedQuantity(
                              item.card_id,
                              item.quantity - 1
                            )
                          }
                        >
                          −
                        </button>

                        <strong>{item.quantity}</strong>

                        <button
                          type="button"
                          onClick={() =>
                            changeRequestedQuantity(
                              item.card_id,
                              item.quantity + 1
                            )
                          }
                          disabled={combinedTotal >= 20}
                        >
                          +
                        </button>

                        <button
                          type="button"
                          className="trade-remove-card"
                          onClick={() =>
                            changeRequestedQuantity(item.card_id, 0)
                          }
                          aria-label={`Retirer ${card?.name ?? 'la carte'}`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <label className="trade-coins-field">
              <span>Pièces demandées</span>

              <div>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step={1}
                  value={requestedCoins}
                  onChange={(event) =>
                    setRequestedCoins(
                      Math.max(
                        0,
                        Math.min(
                          1000,
                          Number(event.target.value) || 0
                        )
                      )
                    )
                  }
                />
                <strong>◈</strong>
              </div>

              <small>Maximum : 1 000 pièces.</small>
            </label>

            <div className="trade-draft-value">
              <span>Valeur demandée</span>
              <strong>
                {formatNumber(requestedValue + requestedCoins)} pièces
              </strong>
            </div>
          </div>
        )}

        <label className="trade-coins-field">
          <span>Pièces proposées</span>

          <div>
            <input
              type="number"
              min={0}
              max={1000}
              step={1}
              value={draftCoins}
              onChange={(event) =>
                setDraftCoins(
                  Math.max(
                    0,
                    Math.min(1000, Number(event.target.value) || 0)
                  )
                )
              }
            />
            <strong>◈</strong>
          </div>

          <small>Maximum : 1 000 pièces par joueur.</small>
        </label>

        <div className="trade-draft-value">
          <span>Valeur de ta proposition</span>
          <strong>
            {formatNumber(valueDisplayed)} pièces
          </strong>
        </div>

        {includeRequested && (
          <div className="trade-balance">
            <div>
              <span className="trade-balance-label">
                ÉQUILIBRE DE L&apos;ÉCHANGE
              </span>

              {valueDisplayed === requestedValue + requestedCoins ? (
                <strong className="trade-balanced">
                  ✓ Échange parfaitement équilibré
                </strong>
              ) : valueDisplayed > requestedValue + requestedCoins ? (
                <strong className="trade-favorable">
                  Tu proposes{' '}
                  {formatNumber(
                    valueDisplayed - requestedValue - requestedCoins
                  )}{' '}
                  pièces de plus
                </strong>
              ) : (
                <strong className="trade-unfavorable">
                  Tu demandes{' '}
                  {formatNumber(
                    requestedValue + requestedCoins - valueDisplayed
                  )}{' '}
                  pièces de plus
                </strong>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          className="trade-primary-button"
          onClick={onSubmit}
          disabled={
            !!loading ||
            (includeRequested && loadingInventory)
          }
        >
          {loading ? 'Envoi...' : submitLabel}
        </button>
      </div>
    );
  }

  function renderTrade(trade: Trade) {
    const status = getTradeStatus(trade);
    const isProposer = trade.proposer_id === currentUserId;

    const myOffer = isProposer
      ? trade.proposer_id
      : trade.recipient_id;

    const otherOffer = isProposer
      ? trade.recipient_id
      : trade.proposer_id;

    const myValue = getSideValue(trade, myOffer);
    const otherValue = getSideValue(trade, otherOffer);
    const difference = Math.abs(myValue - otherValue);

    const currentUserMustRespond =
      status === 'pending' && trade.offer_by !== currentUserId;

    const isCountering = activeTradeId === trade.id;

    return (
      <article className="trade-card" key={trade.id}>
        <div className="trade-card-header">
          <div>
            <span className="trade-eyebrow">
              {isProposer ? 'DEMANDE ENVOYÉE À' : 'DEMANDE REÇUE DE'}
            </span>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                marginTop: 8,
              }}
            >
              <PlayerAvatar
                url={
                  isProposer
                    ? trade.recipient_avatar_url
                    : trade.proposer_avatar_url
                }
                name={getTradePlayer(trade)}
              />

              <h3>{getTradePlayer(trade)}</h3>
            </div>

            <small>
              Créé le {formatDate(trade.created_at)}
            </small>
          </div>

          <span className={`trade-status trade-status-${status}`}>
            {status === 'pending' && 'En attente'}
            {status === 'accepted' && 'Accepté'}
            {status === 'declined' && 'Refusé'}
            {status === 'expired' && 'Expiré'}
          </span>
        </div>

        <div className="trade-sides">
          {[
            {
              id: trade.proposer_id,
              title: 'Proposition initiale',
              coins: trade.proposer_coins,
            },
            {
              id: trade.recipient_id,
              title: 'Contre-offre',
              coins: trade.recipient_coins,
            },
          ].map((side) => {
            const sideItems = trade.items.filter(
              (item) => item.owner_id === side.id
            );

            const sideValue = getSideValue(trade, side.id);
            const isMine = side.id === currentUserId;

            const sideName = isMine
              ? 'Toi'
              : getTradePlayer(trade);

            const sideAvatar = isMine
              ? null
              : side.id === trade.proposer_id
                ? trade.proposer_avatar_url
                : trade.recipient_avatar_url;

            return (
              <div className="trade-side" key={side.id}>
                <div
                  className="trade-side-heading"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <PlayerAvatar
                    url={sideAvatar}
                    name={sideName}
                  />

                  <div>
                    <strong>{sideName}</strong>
                    <span>{side.title}</span>
                  </div>
                </div>

                <div className="trade-side-items">
                  {sideItems.length === 0 ? (
                    <p className="trade-no-items">
                      Aucune carte proposée
                    </p>
                  ) : (
                    sideItems.map((item) => {
                      const missing =
                        !isMine &&
                        (ownedMap.get(item.card_id)?.quantity ?? 0) <= 0;

                      return (
                        <div
                          className="trade-offered-card"
                          key={item.id}
                        >
                          <div className="trade-offered-image">
                            {item.card?.image_url ? (
                              <img
                                src={item.card.image_url}
                                alt={item.card.name}
                              />
                            ) : (
                              <span>🃏</span>
                            )}

                            {missing && (
                              <span className="trade-missing-badge">
                                Manquante
                              </span>
                            )}
                          </div>

                          <div className="trade-offered-info">
                            <strong>
                              {item.card?.name ?? 'Carte inconnue'}
                            </strong>
                            <small>× {item.quantity}</small>
                          </div>

                          <span className="trade-offered-value">
                            {formatNumber(
                              (item.card?.buyback_price ?? 0) *
                                item.quantity
                            )} ◈
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="trade-side-coins">
                  <span>Pièces ajoutées</span>
                  <strong>{formatNumber(side.coins)} ◈</strong>
                </div>

                <div className="trade-side-total">
                  <span>Valeur totale</span>
                  <strong>{formatNumber(sideValue)} pièces</strong>
                </div>
              </div>
            );
          })}
        </div>

        <div className="trade-balance">
          <div>
            <span className="trade-balance-label">
              ÉQUILIBRE DE L&apos;ÉCHANGE
            </span>

            {difference === 0 ? (
              <strong className="trade-balanced">
                <span>✓</span> Échange parfaitement équilibré
              </strong>
            ) : myValue > otherValue ? (
              <strong className="trade-favorable">
                Ta proposition vaut {formatNumber(difference)} pièces de plus
              </strong>
            ) : (
              <strong className="trade-unfavorable">
                La proposition adverse vaut {formatNumber(difference)} pièces de plus
              </strong>
            )}
          </div>

          <div className="trade-balance-values">
            <span>Toi : {formatNumber(myValue)}</span>
            <span>Autre : {formatNumber(otherValue)}</span>
          </div>
        </div>

        {status === 'pending' && (
          <div className="trade-expiration">
            Demande valable jusqu&apos;au {formatDate(trade.expires_at)}
          </div>
        )}

        {status === 'pending' && currentUserMustRespond && (
          <div className="trade-actions">
            <button
              type="button"
              className="trade-primary-button"
              onClick={() => acceptTrade(trade)}
              disabled={!!loading}
            >
              {loading === trade.id ? 'Traitement...' : 'Accepter'}
            </button>

            <button
              type="button"
              className="trade-secondary-button"
              onClick={() => {
                setActiveTradeId(isCountering ? null : trade.id);
                resetDraft();
                setErrorMessage('');
              }}
              disabled={!!loading}
            >
              {isCountering ? 'Annuler' : 'Faire une contre-offre'}
            </button>

            <button
              type="button"
              className="trade-danger-button"
              onClick={() => declineTrade(trade)}
              disabled={!!loading}
            >
              Refuser
            </button>
          </div>
        )}

        {status === 'pending' && !currentUserMustRespond && (
          <p className="trade-waiting">
            <span>◷</span> En attente de la réponse de l&apos;autre joueur.
          </p>
        )}

        {isCountering && (
          <div className="trade-counter-panel">
            {renderDraftEditor(
              () => counterOffer(trade),
              'Envoyer ma contre-offre'
            )}
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="trades-container">
      <header className="trades-header">
        <div>
          <span className="trades-eyebrow">MMI POCKET EXCHANGE</span>
          <h1>Échanges</h1>
          <p>
            Propose des cartes et des pièces aux autres joueurs,
            puis négocie pour trouver le meilleur échange.
          </p>
        </div>

        <div className="trades-header-icon">⇄</div>
      </header>

      {message && (
        <div className="trade-message trade-message-success">
          {message}
        </div>
      )}

      {errorMessage && (
        <div className="trade-message trade-message-error">
          {errorMessage}
        </div>
      )}

      <div className="trades-toolbar">
        <div className="trades-tabs">
          <button
            type="button"
            className={activeTab === 'all' ? 'active' : ''}
            onClick={() => setActiveTab('all')}
          >
            Tous
          </button>

          <button
            type="button"
            className={activeTab === 'incoming' ? 'active' : ''}
            onClick={() => setActiveTab('incoming')}
          >
            Reçus
          </button>

          <button
            type="button"
            className={activeTab === 'outgoing' ? 'active' : ''}
            onClick={() => setActiveTab('outgoing')}
          >
            Envoyés
          </button>
        </div>

        <button
          type="button"
          className="trade-new-button"
          onClick={() => {
            setShowNewTrade((previous) => !previous);
            setErrorMessage('');
            setMessage('');
          }}
        >
          + Nouvel échange
        </button>
      </div>

      {showNewTrade && (
        <section className="trade-new-panel">
          <div className="trade-new-heading">
            <div>
              <span className="trade-eyebrow">NOUVELLE DEMANDE</span>
              <h2>Choisir un joueur</h2>
            </div>

            <button
              type="button"
              className="trade-close-button"
              onClick={closeNewTrade}
              disabled={!!loading}
            >
              ×
            </button>
          </div>

          <label className="trade-player-field">
            Joueur destinataire

            <select
              value={selectedPlayer}
              onChange={(event) => {
                setSelectedPlayer(event.target.value);
                setErrorMessage('');
                setRecipientInventory([]);
                setRequestedItems([]);
              }}
            >
              <option value="">Sélectionner un joueur...</option>

              {availablePlayers.map((player) => (
                <option
                  value={player.user_id}
                  key={player.user_id}
                >
                  {getPlayerName(
                    player.username,
                    player.display_name
                  )} (@{player.username})
                </option>
              ))}
            </select>
          </label>

          {selectedPlayer &&
            renderDraftEditor(
              createTrade,
              'Envoyer la demande',
              true
            )}
        </section>
      )}

      <div className="trades-list-heading">
        <div>
          <span className="trade-eyebrow">TES TRANSACTIONS</span>

          <h2>
            {activeTab === 'incoming'
              ? 'Demandes reçues'
              : activeTab === 'outgoing'
                ? 'Demandes envoyées'
                : 'Toutes les demandes'}
          </h2>
        </div>

        <span>{visibleTrades.length} échange(s)</span>
      </div>

      {visibleTrades.length === 0 ? (
        <div className="trades-empty">
          <span>⇄</span>
          <h3>Aucun échange pour le moment</h3>
          <p>
            Lance une demande à un autre joueur pour commencer à échanger.
          </p>

          {!showNewTrade && (
            <button
              type="button"
              className="trade-primary-button"
              onClick={() => setShowNewTrade(true)}
            >
              Créer un échange
            </button>
          )}
        </div>
      ) : (
        <div className="trades-list">
          {visibleTrades.map(renderTrade)}
        </div>
      )}
    </div>
  );
}
