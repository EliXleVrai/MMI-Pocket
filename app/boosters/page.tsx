
'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { RarityBadge } from '@/components/rarity-badge';

type Booster = {
  id: string;
  name: string;
  energy_cost: number;
  cards_per_pack: number;
  extension_id: string;
  image_url: string | null;
  image_position_x: number;
  image_position_y: number;
  image_zoom: number;
};

type Extension = {
  id: string;
  name: string;
  cover_url: string | null;
  image_position_x: number;
  image_position_y: number;
  image_zoom: number;
};

type WonCard = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  image_position_x: number;
  image_position_y: number;
  image_zoom: number;
  rarity:
    | 'common'
    | 'uncommon'
    | 'rare'
    | 'epic'
    | 'legendary'
    | 'mythic'
    | 'divine'
    | 'festive'
    | 'spooky';
  card_number: number | null;
};

type OpeningResult = {
  opening_id: string;
  energy_spent: number;
  lucky?: boolean;
  cards: WonCard[];
};

const rarityOrder: Record<WonCard['rarity'], number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
  mythic: 6,
  divine: 7,
  festive : 8,
  spooky : 8,
};

export default function BoostersPage() {
  const supabase = createClient();

  const [boosters, setBoosters] = useState<Booster[]>([]);
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [energy, setEnergy] = useState(0);
  const [maxEnergy, setMaxEnergy] = useState(20);
  const [nextEnergyAt, setNextEnergyAt] = useState<string | null>(null);
  const [energyCountdown, setEnergyCountdown] = useState('');
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openingBoosterName, setOpeningBoosterName] = useState<string | null>(
    null
  );
  const [result, setResult] = useState<OpeningResult | null>(null);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isCardRevealed, setIsCardRevealed] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [error, setError] = useState('');

  // Détection automatique des boosters de Noël
  const isChristmasBooster =
    openingBoosterName?.startsWith('Noël') ?? false;

  // Chargement des données
  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setError('');

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        setError('Tu dois être connecté pour ouvrir des boosters.');
        setLoading(false);
        return;
      }

      const [boostersResult, extensionsResult, walletResult] =
        await Promise.all([
          supabase
            .from('boosters')
            .select(`
              id,
              name,
              energy_cost,
              cards_per_pack,
              extension_id,
              image_url,
              image_position_x,
              image_position_y,
              image_zoom
            `)
            .eq('is_active', true)
            .order('name'),

          supabase
            .from('extensions')
            .select(`
              id,
              name,
              cover_url,
              image_position_x,
              image_position_y,
              image_zoom
            `)
            .eq('is_active', true),

          supabase.rpc('recharge_player_energy'),
        ]);

      if (boostersResult.error) {
        console.error('Erreur boosters :', boostersResult.error);
        setError('Impossible de charger les boosters.');
      } else {
        setBoosters((boostersResult.data ?? []) as Booster[]);
      }

      if (extensionsResult.error) {
        console.error('Erreur extensions :', extensionsResult.error);
        setError('Impossible de charger les extensions.');
      } else {
        setExtensions((extensionsResult.data ?? []) as Extension[]);
      }

      if (walletResult.error) {
        setError('Impossible de charger ton énergie.');
      } else {
        setEnergy(walletResult.data.energy);
        setMaxEnergy(walletResult.data.max_energy);
        setNextEnergyAt(walletResult.data.next_energy_at);
      }

      setLoading(false);
    }

    void loadData();
  }, [supabase]);

  // Recharge automatique de l'énergie
  useEffect(() => {
    if (!nextEnergyAt || energy >= maxEnergy) {
      setEnergyCountdown('');
      return;
    }

    async function refreshEnergy() {
      const { data, error } = await supabase.rpc(
        'recharge_player_energy'
      );

      if (error || !data) return;

      setEnergy(data.energy);
      setMaxEnergy(data.max_energy);
      setNextEnergyAt(data.next_energy_at);
    }

    function updateCountdown() {
      const remaining = Math.max(
        0,
        Math.ceil(
          (new Date(nextEnergyAt!).getTime() - Date.now()) / 1000
        )
      );

      if (remaining <= 0) {
        setNextEnergyAt(null);
        void refreshEnergy();
        return;
      }

      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;

      setEnergyCountdown(
        `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      );
    }

    updateCountdown();

    const timer = setInterval(updateCountdown, 1000);

    return () => clearInterval(timer);
  }, [nextEnergyAt, energy, maxEnergy, supabase]);

  // Ouverture d'un booster
  async function openBooster(booster: Booster) {
    if (openingId) return;

    setError('');
    setResult(null);
    setShowSummary(false);
    setCurrentCardIndex(0);
    setIsCardRevealed(false);
    setOpeningBoosterName(booster.name);

    if (energy < booster.energy_cost) {
      setError('Tu ne possèdes pas assez d’énergie pour ouvrir ce booster.');
      setOpeningBoosterName(null);
      return;
    }

    setOpeningId(booster.id);

    const { data, error: openingError } = await supabase.rpc(
      'open_booster',
      { p_booster_id: booster.id }
    );

    if (openingError) {
      setError(openingError.message);
      setOpeningId(null);
      setOpeningBoosterName(null);
      return;
    }

    const opening = data as OpeningResult;

    // Récupération du cadrage enregistré pour chaque carte
    const cardIds = opening.cards.map((card) => card.id);

    if (cardIds.length > 0) {
      const { data: framingRows, error: framingError } = await supabase
        .from('cards')
        .select('id, image_position_x, image_position_y, image_zoom')
        .in('id', cardIds);

      if (framingError) {
        console.error(
          'Erreur récupération cadrage des cartes :',
          framingError
        );
      }

      const framingMap = new Map(
        (framingRows ?? []).map((card) => [card.id, card])
      );

      opening.cards = opening.cards.map((card) => {
        const framing = framingMap.get(card.id);

        return {
          ...card,
          image_position_x: framing?.image_position_x ?? 50,
          image_position_y: framing?.image_position_y ?? 50,
          image_zoom: framing?.image_zoom ?? 1,
        };
      });
    }

    // Les cartes les plus rares apparaissent en dernier
    opening.cards.sort(
      (a, b) => rarityOrder[a.rarity] - rarityOrder[b.rarity]
    );

    setResult(opening);

    // Le serveur décide si la recharge naturelle reprend après la dépense.
    const { data: refreshedEnergy, error: energyRefreshError } =
      await supabase.rpc('recharge_player_energy');

    if (!energyRefreshError && refreshedEnergy) {
      setEnergy(refreshedEnergy.energy);
      setMaxEnergy(refreshedEnergy.max_energy);
      setNextEnergyAt(refreshedEnergy.next_energy_at);
    } else {
      setEnergy((current) => current - opening.energy_spent);
    }

    setOpeningId(null);
  }

  function getExtension(extensionId: string) {
    return extensions.find((extension) => extension.id === extensionId);
  }

  // Passage à la carte suivante
  function nextCard() {
    if (!result) return;

    if (currentCardIndex < result.cards.length - 1) {
      setCurrentCardIndex((current) => current + 1);
      setIsCardRevealed(false);
    } else {
      setShowSummary(true);
    }
  }

  // Révélation ou passage à la carte suivante
  function revealOrNextCard() {
    if (!result || showSummary) return;

    if (!isCardRevealed) {
      setIsCardRevealed(true);
    } else {
      nextCard();
    }
  }

  // Gestion globale de la barre Espace
  useEffect(() => {
    if (!result || showSummary) return;

    function handleSpacebar(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat) return;

      const target = event.target as HTMLElement;

      // Ne pas interférer avec les champs de saisie
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      // Première pression : révéler la carte
      if (!isCardRevealed) {
        setIsCardRevealed(true);
        return;
      }

      // Pression suivante : carte suivante
      if (result && currentCardIndex < result.cards.length - 1) {
        setCurrentCardIndex((current) => current + 1);
        setIsCardRevealed(false);
      } else {
        setShowSummary(true);
      }
    }

    document.addEventListener('keydown', handleSpacebar, true);

    return () => {
      document.removeEventListener('keydown', handleSpacebar, true);
    };
  }, [result, showSummary, isCardRevealed, currentCardIndex]);

  // Fermeture du récapitulatif
  function closeOpening() {
    setResult(null);
    setShowSummary(false);
    setCurrentCardIndex(0);
    setIsCardRevealed(false);
    setOpeningBoosterName(null);
  }

  const currentCard = result?.cards[currentCardIndex];

  return (
    <main
      className={`page-container booster-page ${
        result ? 'booster-opening-active' : ''
      }`}
      style={
        result
          ? {
              userSelect: 'none',
              WebkitUserSelect: 'none',
            }
          : undefined
      }
      onSelect={(event) => {
        if (result) {
          window.getSelection()?.removeAllRanges();
          event.preventDefault();
        }
      }}
      onDragStart={(event) => {
        if (result) event.preventDefault();
      }}
    >
      <div className="booster-page-heading">
        <div>
          <span className="booster-eyebrow">MMI POCKET</span>
          <h1>Ouvrir des boosters</h1>
          <p className="page-description">
            Dépense ton énergie et découvre de nouvelles cartes !
          </p>
        </div>

        <div className="booster-energy-display">
          <span>⚡</span>
          <div>
            <strong>{energy} / {maxEnergy}</strong>
            <small>
              {energy >= maxEnergy
                ? energy > maxEnergy
                  ? 'Énergie bonus disponible'
                  : 'Énergie maximale'
                : energyCountdown
                  ? `Prochaine énergie dans ${energyCountdown}`
                  : 'Recharge en cours...'}
            </small>
          </div>
        </div>
      </div>

      {error && (
        <div className="booster-error">
          {error}
        </div>
      )}

      {/* LISTE DES BOOSTERS */}

      {!result && (
        <>
          {boosters.length === 0 ? (
            <div className="booster-empty">
              <span>🎁</span>
              <h2>Aucun booster disponible</h2>
              <p>
                Reviens plus tard, de nouveaux boosters arriveront bientôt.
              </p>
            </div>
          ) : (
            <div className="booster-list">
              {boosters.map((booster) => {
                const extension = getExtension(booster.extension_id);

                const productImage =
                  booster.image_url || extension?.cover_url;

                const positionX = booster.image_url
                  ? booster.image_position_x
                  : extension?.image_position_x ?? 50;

                const positionY = booster.image_url
                  ? booster.image_position_y
                  : extension?.image_position_y ?? 50;

                const zoom = booster.image_url
                  ? booster.image_zoom
                  : extension?.image_zoom ?? 1;

                return (
                  <article className="booster-product" key={booster.id}>
                    <div className="booster-product-image">
                      {productImage ? (
                        <img
                          src={productImage}
                          alt={
                            booster.image_url
                              ? booster.name
                              : extension?.name ?? booster.name
                          }
                          draggable={false}
                          style={{
                            objectPosition: `${positionX ?? 50}% ${positionY ?? 50}%`,
                            transform: `scale(${zoom ?? 1})`,
                          }}
                        />
                      ) : (
                        <span>🎴</span>
                      )}
                    </div>

                    <div className="booster-product-content">
                      <span className="booster-product-extension">
                        {extension?.name ?? 'Extension'}
                      </span>

                      <h2>{booster.name}</h2>

                      <p>
                        Un paquet contenant {booster.cards_per_pack} cartes
                        à découvrir.
                      </p>

                      <div className="booster-product-footer">
                        <span className="booster-cost">
                          ⚡ {booster.energy_cost}
                        </span>

                        <button
                          type="button"
                          onClick={() => openBooster(booster)}
                          disabled={openingId !== null}
                        >
                          {openingId === booster.id
                            ? 'Ouverture...'
                            : 'Ouvrir le booster'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* OUVERTURE DES CARTES */}

      {result && !showSummary && currentCard && (
        <section
          className="booster-opening"
          onDragStart={(event) => event.preventDefault()}
        >
          {result.lucky && (
            <div className="lucky-booster-banner">
              <div className="lucky-booster-stars">✦ ✧ ✦</div>
              <div className="lucky-booster-icon">🌟</div>
              <h2>BOOSTER CHANCEUX !</h2>
              <p>
                Une chance sur 500 !
                Toutes tes cartes sont épiques ou légendaires !
              </p>
              <div className="lucky-booster-stars">✧ ✦ ✧</div>
            </div>
          )}

          <div className="booster-opening-heading">
            <span className="booster-eyebrow">OUVERTURE EN COURS</span>
            <h2>Découvre tes cartes !</h2>
            <p>
              Carte {currentCardIndex + 1} sur {result.cards.length}
            </p>
          </div>

          <div className="booster-progress">
            {result.cards.map((card, index) => (
              <div
                key={`${card.id}-${index}`}
                className={`booster-progress-dot ${
                  index < currentCardIndex
                    ? 'completed'
                    : index === currentCardIndex
                      ? 'current'
                      : ''
                }`}
              />
            ))}
          </div>

          <div className="booster-single-card-area">
            <div
              key={`${currentCard.id}-${currentCardIndex}`}
              className={`booster-flip-card ${
                isCardRevealed ? 'is-revealed' : ''
              } rarity-${currentCard.rarity} ${
                result.lucky ? 'lucky-booster-card' : ''
              } ${
                isChristmasBooster ? 'christmas-booster-opening' : ''
              } ${
                currentCard.rarity === 'festive' ? 'seasonal-festive-opening' : ''
              } ${
                currentCard.rarity === 'spooky' ? 'seasonal-spooky-opening' : ''
              }`}
              onClick={revealOrNextCard}
              role="button"
              tabIndex={0}
              aria-label={
                isCardRevealed
                  ? 'Passer à la carte suivante'
                  : 'Révéler la carte'
              }
            >
              <div className="booster-card-inner">
                <div
                  className={`booster-card-face booster-card-back ${
                    isChristmasBooster
                      ? 'christmas-booster-card-back'
                      : ''
                  }`}
                >
                  <div className="booster-card-back-pattern">
                    <span>MMI</span>
                    <strong>POCKET</strong>
                    <div>✦</div>
                    <small>UNE CARTE À DÉCOUVRIR</small>
                  </div>
                </div>

                <div className="booster-card-face booster-card-front">
                  <div className="booster-single-image">
                    {currentCard.image_url ? (
                      <img
                        src={currentCard.image_url}
                        alt={currentCard.name}
                        draggable={false}
                        style={{
                          objectPosition: `${currentCard.image_position_x ?? 50}% ${currentCard.image_position_y ?? 50}%`,
                          transform: `scale(${currentCard.image_zoom ?? 1})`,
                        }}
                      />
                    ) : (
                      <span>🃏</span>
                    )}
                  </div>

                  <div className="booster-single-info">
                    <RarityBadge rarity={currentCard.rarity} />
                    <h3>{currentCard.name}</h3>

                    {currentCard.card_number !== null && (
                      <small>#{currentCard.card_number}</small>
                    )}

                    {currentCard.description && (
                      <p>{currentCard.description}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="booster-reveal-actions">
            {!isCardRevealed ? (
              <button
                className="booster-reveal-button"
                onClick={() => setIsCardRevealed(true)}
              >
                Révéler la carte
              </button>
            ) : (
              <button
                className="booster-reveal-button"
                onClick={nextCard}
              >
                {currentCardIndex < result.cards.length - 1
                  ? 'Carte suivante →'
                  : 'Voir mes cartes obtenues'}
              </button>
            )}

            <button
              type="button"
              className="secondary-button"
              onClick={() => setShowSummary(true)}
            >
              Passer au récapitulatif
            </button>
          </div>
        </section>
      )}

      {/* RÉCAPITULATIF */}

      {result && showSummary && (
        <section className="booster-summary">
          {result.lucky && (
            <div className="lucky-summary-banner">
              <span>🌟</span>
              <div>
                <h2>OUVERTURE EXCEPTIONNELLE !</h2>
                <p>
                  Tu as obtenu un booster chanceux :
                  100 % de cartes épiques ou légendaires !
                </p>
              </div>
              <span>✨</span>
            </div>
          )}

          <section className="booster-result">
            <div className="booster-result-heading">
              <span>✨</span>
              <h2>Ton ouverture est terminée !</h2>
              <p>
                {result.cards.length} cartes ajoutées à ta collection.
              </p>
            </div>

            <div className="booster-result-grid">
              {result.cards.map((card, index) => (
                <article
                  className={`booster-won-card rarity-${card.rarity}`}
                  key={`${card.id}-${index}`}
                >
                  <div className="booster-won-image">
                    {card.image_url ? (
                      <img
                        src={card.image_url}
                        alt={card.name}
                        draggable={false}
                        style={{
                          objectPosition: `${card.image_position_x ?? 50}% ${card.image_position_y ?? 50}%`,
                          transform: `scale(${card.image_zoom ?? 1})`,
                        }}
                      />
                    ) : (
                      <span>🃏</span>
                    )}
                  </div>

                  <div className="booster-won-info">
                    <RarityBadge rarity={card.rarity} />
                    <h3>{card.name}</h3>

                    {card.card_number !== null && (
                      <small>#{card.card_number}</small>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="booster-summary-actions">
            <button
              className="booster-reveal-button"
              onClick={closeOpening}
            >
              Retour aux boosters
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
