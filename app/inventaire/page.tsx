'use client';

import { useEffect, useState } from 'react';
import { Coins, Package, Sparkles, Zap, ChevronRight, X } from 'lucide-react';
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
    extension: {
      name: string;
    } | null;
  } | null;
};

type Wallet = {
  coins: number;
  energy: number;
  max_energy: number;
};

type WonCard = {
  id: string;
  name: string;
  description: string | null;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'divine' | 'festive' | 'spooky';
  image_url: string | null;
  card_number: number | null;
  image_position_x?: number;
  image_position_y?: number;
  image_zoom?: number;
};

type OpeningResult = {
  opening_id: string;
  booster_name: string;
  energy_spent: number;
  cards: WonCard[];
};

export default function InventoryPage() {
  const [items, setItems] = useState<InventoryBooster[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [opening, setOpening] = useState<OpeningResult | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadInventory() {
    const supabase = createClient();
    setLoading(true);
    setError('');

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError('Connecte-toi pour consulter ton inventaire.');
      setLoading(false);
      return;
    }

    const [inventoryResult, walletResult, energyResult] = await Promise.all([
      supabase
        .from('player_inventory')
        .select(`
          id,
          quantity,
          booster:boosters (
            id,
            name,
            cards_per_pack,
            image_url,
            image_position_x,
            image_position_y,
            image_zoom,
            extension:extensions ( name )
          )
        `)
        .eq('item_type', 'booster')
        .order('created_at', { ascending: true }),
      supabase
        .from('player_wallets')
        .select('coins, energy, max_energy')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase.rpc('recharge_player_energy'),
    ]);

    if (inventoryResult.error) {
      setError("Impossible de charger ton inventaire. Vérifie que la migration SQL a bien été exécutée.");
    } else {
      setItems((inventoryResult.data ?? []) as unknown as InventoryBooster[]);
    }

    if (walletResult.error) {
      setError("Impossible de charger ton portefeuille.");
    } else if (walletResult.data) {
      setWallet({
        coins: walletResult.data.coins,
        energy: energyResult.data?.energy ?? walletResult.data.energy,
        max_energy: energyResult.data?.max_energy ?? walletResult.data.max_energy,
      });
    }

    setLoading(false);
  }

  useEffect(() => {
    void loadInventory();
    // Le chargement initial ne dépend pas des états de rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openBooster(item: InventoryBooster) {
    if (openingId || !item.booster) return;

    setOpeningId(item.id);
    setError('');
    setNotice('');
    setOpening(null);

    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc(
      'open_inventory_booster',
      { p_inventory_id: item.id }
    );

    if (rpcError) {
      setError(rpcError.message);
      setOpeningId(null);
      return;
    }

    const result = data as OpeningResult;
    const ids = result.cards.map((card) => card.id);

    if (ids.length) {
      const { data: frames } = await supabase
        .from('cards')
        .select('id, image_position_x, image_position_y, image_zoom')
        .in('id', ids);

      const frameMap = new Map((frames ?? []).map((frame) => [frame.id, frame]));
      result.cards = result.cards.map((card) => ({
        ...card,
        image_position_x: frameMap.get(card.id)?.image_position_x ?? 50,
        image_position_y: frameMap.get(card.id)?.image_position_y ?? 50,
        image_zoom: frameMap.get(card.id)?.image_zoom ?? 1,
      }));
    }

    setOpening(result);
    setOpeningId(null);
    setNotice('Booster ouvert gratuitement : aucune énergie dépensée.');
    await loadInventory();
  }

  function closeOpening() {
    setOpening(null);
    setNotice('');
  }

  return (
    <main className="page-container inventory-page">
      <header className="inventory-heading">
        <div>
          <span className="inventory-eyebrow"><Sparkles size={14} /> MMI POCKET</span>
          <h1>Mon inventaire</h1>
          <p>Retrouve ici tes objets et les boosters gagnés pendant les événements.</p>
        </div>
        <div className="inventory-heading-icon"><Package size={30} /></div>
      </header>

      <section className="inventory-wallet-grid" aria-label="Ressources">
        <article className="inventory-wallet-card">
          <span className="inventory-wallet-icon coins"><Coins size={21} /></span>
          <div><small>Pièces</small><strong>{wallet ? wallet.coins.toLocaleString('fr-FR') : '—'}</strong></div>
        </article>
        <article className="inventory-wallet-card">
          <span className="inventory-wallet-icon energy"><Zap size={21} /></span>
          <div><small>Énergie</small><strong>{wallet ? `${wallet.energy} / ${wallet.max_energy}` : '—'}</strong></div>
        </article>
      </section>

      <section className="inventory-section">
        <div className="inventory-section-heading">
          <div><span className="inventory-section-kicker">OBJETS POSSÉDÉS</span><h2>Boosters</h2></div>
          <span className="inventory-total">{items.reduce((sum, item) => sum + item.quantity, 0)} au total</span>
        </div>

        {loading ? (
          <p className="inventory-message">Chargement de ton inventaire…</p>
        ) : error ? (
          <p className="inventory-message inventory-error">{error}</p>
        ) : items.length === 0 ? (
          <div className="inventory-empty">
            <Package size={34} />
            <strong>Ton inventaire est vide</strong>
            <p>Les boosters récupérés dans les événements apparaîtront ici.</p>
          </div>
        ) : (
          <div className="inventory-booster-grid">
            {items.map((item) => {
              const booster = item.booster;
              if (!booster) return null;
              return (
                <article className="inventory-booster-card" key={item.id}>
                  <div className="inventory-booster-art">
                    {booster.image_url ? (
                      <img
                        src={booster.image_url}
                        alt={booster.name}
                        style={{
                          objectPosition: `${booster.image_position_x ?? 50}% ${booster.image_position_y ?? 50}%`,
                          transform: `scale(${booster.image_zoom ?? 1})`,
                        }}
                      />
                    ) : <Package size={42} />}
                    <span className="inventory-quantity">× {item.quantity}</span>
                  </div>
                  <div className="inventory-booster-info">
                    <small>{booster.extension?.name ?? 'Extension'}</small>
                    <h3>{booster.name}</h3>
                    <p>{booster.cards_per_pack} cartes à découvrir</p>
                    <button
                      type="button"
                      onClick={() => void openBooster(item)}
                      disabled={openingId !== null}
                    >
                      {openingId === item.id ? 'Ouverture…' : 'Ouvrir gratuitement'}
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {notice && !opening && <p className="inventory-success">{notice}</p>}
      {opening && (
        <div className="inventory-opening-overlay" role="dialog" aria-modal="true" aria-label="Résultat du booster">
          <section className="inventory-opening-panel">
            <button type="button" className="inventory-close" onClick={closeOpening} aria-label="Fermer"><X size={20} /></button>
            <span className="inventory-eyebrow"><Sparkles size={14} /> OUVERTURE GRATUITE</span>
            <h2>{opening.booster_name}</h2>
            <p className="inventory-opening-subtitle">{opening.cards.length} cartes ajoutées à ta collection · 0 énergie dépensée</p>
            <div className="inventory-won-grid">
              {opening.cards.map((card, index) => (
                <article className={`inventory-won-card rarity-${card.rarity}`} key={`${card.id}-${index}`}>
                  <div className="inventory-won-image">
                    {card.image_url ? (
                      <img
                        src={card.image_url}
                        alt={card.name}
                        style={{
                          objectPosition: `${card.image_position_x ?? 50}% ${card.image_position_y ?? 50}%`,
                          transform: `scale(${card.image_zoom ?? 1})`,
                        }}
                      />
                    ) : <span>🃏</span>}
                  </div>
                  <div className="inventory-won-info">
                    <RarityBadge rarity={card.rarity} />
                    <strong>{card.name}</strong>
                    {card.card_number !== null && <small>#{card.card_number}</small>}
                  </div>
                </article>
              ))}
            </div>
            <button type="button" className="inventory-done" onClick={closeOpening}>Continuer</button>
          </section>
        </div>
      )}
    </main>
  );
}
