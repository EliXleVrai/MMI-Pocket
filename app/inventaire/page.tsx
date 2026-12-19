'use client';

import { useEffect, useState } from 'react';
import { Coins, Package, Sparkles, Zap, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { RarityBadge } from '@/components/rarity-badge';
import './inventaire.css';

type InventoryBooster = {
  id: string;
  quantity: number;
  booster: {
    id: string;
    name: string;
    cards_per_pack: number;
    image_url: string | null;
    image_position_x: number | null;
    image_position_y: number | null;
    image_zoom: number | null;
    extension: { name: string } | null;
  } | null;
};

type Wallet = { coins: number; energy: number; max_energy: number };

type WonCard = {
  id: string;
  name: string;
  description: string | null;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'divine' | 'festive' | 'spooky';
  image_url: string | null;
  card_number: number | null;
  image_position_x: number;
  image_position_y: number;
  image_zoom: number;
};

type OpeningResult = {
  opening_id: string;
  booster_name: string;
  energy_spent: number;
  lucky?: boolean;
  cards: WonCard[];
};

const rarityOrder: Record<WonCard['rarity'], number> = {
  common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5,
  mythic: 6, divine: 7, festive: 8, spooky: 8,
};

export default function InventoryPage() {
  const [items, setItems] = useState<InventoryBooster[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openingBoosterName, setOpeningBoosterName] = useState<string | null>(null);
  const [result, setResult] = useState<OpeningResult | null>(null);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isCardRevealed, setIsCardRevealed] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [error, setError] = useState('');

  const supabase = createClient();
  const isChristmasBooster = openingBoosterName?.startsWith('Noël') ?? false;

  async function loadInventory() {
    setLoading(true);
    setError('');
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError('Connecte-toi pour consulter ton inventaire.');
      setLoading(false);
      return;
    }

    const [inventoryResult, walletResult, energyResult] = await Promise.all([
      supabase.from('player_inventory').select(`
        id, quantity,
        booster:boosters (
          id, name, cards_per_pack, image_url,
          image_position_x, image_position_y, image_zoom,
          extension:extensions ( name )
        )
      `).eq('item_type', 'booster').order('created_at', { ascending: true }),
      supabase.from('player_wallets').select('coins, energy, max_energy')
        .eq('user_id', user.id).maybeSingle(),
      supabase.rpc('recharge_player_energy'),
    ]);

    if (inventoryResult.error) {
      setError("Impossible de charger ton inventaire. Vérifie la migration SQL.");
    } else {
      setItems((inventoryResult.data ?? []) as unknown as InventoryBooster[]);
    }

    if (walletResult.error) {
      setError("Impossible de charger tes ressources.");
    } else if (walletResult.data) {
      setWallet({
        coins: walletResult.data.coins,
        energy: energyResult.data?.energy ?? walletResult.data.energy,
        max_energy: energyResult.data?.max_energy ?? walletResult.data.max_energy,
      });
    }
    setLoading(false);
  }

  useEffect(() => { void loadInventory(); }, []);

  async function openBooster(item: InventoryBooster) {
    if (openingId || !item.booster) return;

    setError('');
    setResult(null);
    setShowSummary(false);
    setCurrentCardIndex(0);
    setIsCardRevealed(false);
    setOpeningBoosterName(item.booster.name);
    setOpeningId(item.id);

    const { data, error: openingError } = await supabase.rpc(
      'open_inventory_booster',
      { p_inventory_id: item.id }
    );

    if (openingError) {
      setError(openingError.message);
      setOpeningId(null);
      setOpeningBoosterName(null);
      return;
    }

    const opening = data as OpeningResult;
    const cardIds = opening.cards.map(card => card.id);

    if (cardIds.length > 0) {
      const { data: framingRows, error: framingError } = await supabase
        .from('cards')
        .select('id, image_position_x, image_position_y, image_zoom')
        .in('id', cardIds);

      if (framingError) console.error('Erreur récupération cadrage des cartes :', framingError);

      const framingMap = new Map((framingRows ?? []).map(card => [card.id, card]));
      opening.cards = opening.cards.map(card => {
        const framing = framingMap.get(card.id);
        return {
          ...card,
          image_position_x: framing?.image_position_x ?? 50,
          image_position_y: framing?.image_position_y ?? 50,
          image_zoom: framing?.image_zoom ?? 1,
        };
      });
    }

    opening.cards.sort((a, b) => rarityOrder[a.rarity] - rarityOrder[b.rarity]);
    setResult(opening);
    setOpeningId(null);
    await loadInventory();
  }

  function nextCard() {
    if (!result) return;
    if (currentCardIndex < result.cards.length - 1) {
      setCurrentCardIndex(current => current + 1);
      setIsCardRevealed(false);
    } else {
      setShowSummary(true);
    }
  }

  function revealOrNextCard() {
    if (!result || showSummary) return;
    if (!isCardRevealed) setIsCardRevealed(true);
    else nextCard();
  }

  useEffect(() => {
    if (!result || showSummary) return;
    function handleSpacebar(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' || target.isContentEditable) return;
      event.preventDefault();
      event.stopPropagation();
      if (!isCardRevealed) setIsCardRevealed(true);
      else if (currentCardIndex < result!.cards.length - 1) {
        setCurrentCardIndex(current => current + 1);
        setIsCardRevealed(false);
      } else setShowSummary(true);
    }
    document.addEventListener('keydown', handleSpacebar, true);
    return () => document.removeEventListener('keydown', handleSpacebar, true);
  }, [result, showSummary, isCardRevealed, currentCardIndex]);

  function closeOpening() {
    setResult(null);
    setShowSummary(false);
    setCurrentCardIndex(0);
    setIsCardRevealed(false);
    setOpeningBoosterName(null);
    void loadInventory();
  }

  const currentCard = result?.cards[currentCardIndex];

  return (
    <main className={`page-container inventory-page ${result ? 'booster-opening-active' : ''}`}
      style={result ? { userSelect: 'none', WebkitUserSelect: 'none' } : undefined}
      onSelect={event => {
        if (result) { window.getSelection()?.removeAllRanges(); event.preventDefault(); }
      }}
      onDragStart={event => { if (result) event.preventDefault(); }}>
      <header className="inventory-heading">
        <div>
          <span className="inventory-eyebrow"><Sparkles size={14} /> MMI POCKET</span>
          <h1>Mon inventaire</h1>
          <p>Retrouve ici tes objets et les boosters gagnés pendant les événements.</p>
        </div>
        <div className="inventory-heading-icon"><Package size={30} /></div>
      </header>

      {!result && (
        <>
          <section className="inventory-wallet-grid" aria-label="Ressources">
            <article className="inventory-wallet-card coins">
              <span className="inventory-wallet-icon"><Coins size={22} /></span>
              <div><small>Pièces</small><strong>{wallet ? wallet.coins.toLocaleString('fr-FR') : '—'}</strong></div>
              <span className="inventory-wallet-decoration" aria-hidden="true">✦</span>
            </article>
            <article className="inventory-wallet-card energy">
              <span className="inventory-wallet-icon"><Zap size={22} /></span>
              <div><small>Énergie</small><strong>{wallet ? `${wallet.energy} / ${wallet.max_energy}` : '—'}</strong></div>
              <span className="inventory-wallet-decoration" aria-hidden="true">❄</span>
            </article>
          </section>

          <section className="inventory-section">
            <div className="inventory-section-heading">
              <div><span className="inventory-section-kicker">OBJETS POSSÉDÉS</span><h2>Boosters</h2></div>
              <span className="inventory-total">{items.reduce((sum, item) => sum + item.quantity, 0)} au total</span>
            </div>

            {loading ? <p className="inventory-message">Chargement de ton inventaire…</p>
              : error ? <p className="inventory-message inventory-error">{error}</p>
              : items.length === 0 ? (
                <div className="inventory-empty"><Package size={34} /><strong>Ton inventaire est vide</strong>
                  <p>Les boosters récupérés dans les événements apparaîtront ici.</p></div>
              ) : (
                <div className="inventory-booster-grid">
                  {items.map(item => {
                    const booster = item.booster;
                    if (!booster) return null;
                    return (
                      <article className="inventory-booster-card" key={item.id}>
                        <div className="inventory-booster-art">
                          {booster.image_url
                            ? <img src={booster.image_url} alt={booster.name} draggable={false}
                                style={{ objectPosition: `${booster.image_position_x ?? 50}% ${booster.image_position_y ?? 50}%`, transform: `scale(${booster.image_zoom ?? 1})` }} />
                            : <Package size={42} />}
                          <span className="inventory-quantity">× {item.quantity}</span>
                        </div>
                        <div className="inventory-booster-info">
                          <small>{booster.extension?.name ?? 'Extension'}</small>
                          <h3>{booster.name}</h3>
                          <p>{booster.cards_per_pack} cartes à découvrir · aucune énergie requise</p>
                          <button type="button" onClick={() => void openBooster(item)} disabled={openingId !== null}>
                            {openingId === item.id ? 'Ouverture…' : 'Ouvrir gratuitement'} <ChevronRight size={16} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
          </section>
        </>
      )}

      {result && !showSummary && currentCard && (
        <section className="booster-opening" onDragStart={event => event.preventDefault()}>
          {result.lucky && (
            <div className="lucky-booster-banner">
              <div className="lucky-booster-stars">✦ ✧ ✦</div><div className="lucky-booster-icon">🌟</div>
              <h2>BOOSTER CHANCEUX !</h2>
              <p>Une chance sur 500 ! Toutes tes cartes sont épiques ou légendaires !</p>
              <div className="lucky-booster-stars">✧ ✦ ✧</div>
            </div>
          )}
          <div className="booster-opening-heading">
            <span className="booster-eyebrow">{isChristmasBooster ? 'OUVERTURE DE NOËL' : 'OUVERTURE EN COURS'}</span>
            <h2>Découvre tes cartes !</h2>
            <p>Carte {currentCardIndex + 1} sur {result.cards.length} · Ouverture gratuite</p>
          </div>
          <div className="booster-progress">
            {result.cards.map((card, index) => (
              <div key={`${card.id}-${index}`} className={`booster-progress-dot ${index < currentCardIndex ? 'completed' : index === currentCardIndex ? 'current' : ''}`} />
            ))}
          </div>
          <div className="booster-single-card-area">
            <div key={`${currentCard.id}-${currentCardIndex}`}
              className={`booster-flip-card ${isCardRevealed ? 'is-revealed' : ''} rarity-${currentCard.rarity} ${result.lucky ? 'lucky-booster-card' : ''} ${isChristmasBooster ? 'christmas-booster-opening' : ''} ${currentCard.rarity === 'festive' ? 'seasonal-festive-opening' : ''} ${currentCard.rarity === 'spooky' ? 'seasonal-spooky-opening' : ''}`}
              onClick={revealOrNextCard} role="button" tabIndex={0}
              aria-label={isCardRevealed ? 'Passer à la carte suivante' : 'Révéler la carte'}>
              <div className="booster-card-inner">
                <div className={`booster-card-face booster-card-back ${isChristmasBooster ? 'christmas-booster-card-back' : ''}`}>
                  <div className="booster-card-back-pattern"><span>MMI</span><strong>POCKET</strong><div>✦</div><small>UNE CARTE À DÉCOUVRIR</small></div>
                </div>
                <div className="booster-card-face booster-card-front">
                  <div className="booster-single-image">
                    {currentCard.image_url ? <img src={currentCard.image_url} alt={currentCard.name} draggable={false}
                      style={{ objectPosition: `${currentCard.image_position_x ?? 50}% ${currentCard.image_position_y ?? 50}%`, transform: `scale(${currentCard.image_zoom ?? 1})` }} /> : <span>🃏</span>}
                  </div>
                  <div className="booster-single-info">
                    <RarityBadge rarity={currentCard.rarity} />
                    <h3>{currentCard.name}</h3>
                    {currentCard.card_number !== null && <small>#{currentCard.card_number}</small>}
                    {currentCard.description && <p>{currentCard.description}</p>}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="booster-reveal-actions">
            {!isCardRevealed
              ? <button className="booster-reveal-button" onClick={() => setIsCardRevealed(true)}>Révéler la carte</button>
              : <button className="booster-reveal-button" onClick={nextCard}>{currentCardIndex < result.cards.length - 1 ? 'Carte suivante →' : 'Voir mes cartes obtenues'}</button>}
            <button type="button" className="secondary-button" onClick={() => setShowSummary(true)}>Passer au récapitulatif</button>
          </div>
        </section>
      )}

      {result && showSummary && (
        <section className="booster-summary">
          {result.lucky && <div className="lucky-summary-banner"><span>🌟</span><div><h2>OUVERTURE EXCEPTIONNELLE !</h2><p>Tu as obtenu un booster chanceux : 100 % de cartes épiques ou légendaires !</p></div><span>✨</span></div>}
          <section className="booster-result">
            <div className="booster-result-heading"><span>✨</span><h2>Ton ouverture est terminée !</h2>
              <p>{result.cards.length} cartes ajoutées à ta collection · 0 énergie dépensée.</p></div>
            <div className="booster-result-grid">
              {result.cards.map((card, index) => (
                <article className={`booster-won-card rarity-${card.rarity}`} key={`${card.id}-${index}`}>
                  <div className="booster-won-image">
                    {card.image_url ? <img src={card.image_url} alt={card.name} draggable={false}
                      style={{ objectPosition: `${card.image_position_x ?? 50}% ${card.image_position_y ?? 50}%`, transform: `scale(${card.image_zoom ?? 1})` }} /> : <span>🃏</span>}
                  </div>
                  <div className="booster-won-info"><RarityBadge rarity={card.rarity} /><h3>{card.name}</h3>
                    {card.card_number !== null && <small>#{card.card_number}</small>}</div>
                </article>
              ))}
            </div>
          </section>
          <div className="booster-summary-actions">
            <button className="booster-reveal-button" onClick={closeOpening}>Retour à mon inventaire</button>
          </div>
        </section>
      )}
    </main>
  );
}
