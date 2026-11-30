
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { TradesView } from '@/components/trades-view';
export const dynamic = 'force-dynamic';

export default async function TradesPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .single();

  if (!profile?.username) redirect('/choisir-pseudo');

  // Mettre à jour les demandes qui ont dépassé leur délai.
  const { error: expirationError } = await supabase.rpc(
    'expire_old_trades'
  );

  if (expirationError) {
    console.error(
      'Erreur lors de l’expiration des échanges :',
      expirationError
    );
  }

  // Charger les données nécessaires à la page.
  const [
    playersResult,
    cardsResult,
    ownedResult,
    tradesResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, display_name')
      .not('username', 'is', null)
      .order('username', { ascending: true }),

    supabase
      .from('cards')
      .select(`
        id,
        name,
        image_url,
        rarity,
        card_number,
        buyback_price,
        is_active
      `),

    supabase
      .from('player_cards')
      .select('card_id, quantity')
      .eq('user_id', user.id),

    supabase
      .from('trades')
      .select(`
        id,
        proposer_id,
        recipient_id,
        status,
        proposer_coins,
        recipient_coins,
        offer_by,
        created_at,
        updated_at,
        expires_at,
        expired_at
      `)
      .or(
        `proposer_id.eq.${user.id},recipient_id.eq.${user.id}`
      )
      .order('updated_at', { ascending: false }),
  ]);

  if (playersResult.error) {
    console.error('Erreur chargement des joueurs :', playersResult.error);
  }

  if (cardsResult.error) {
    console.error('Erreur chargement des cartes :', cardsResult.error);
  }

  if (ownedResult.error) {
    console.error('Erreur chargement de la collection :', ownedResult.error);
  }

  if (tradesResult.error) {
    console.error('Erreur chargement des échanges :', tradesResult.error);
  }

  const playerRows = playersResult.data ?? [];
  const allCards = cardsResult.data ?? [];
  const ownedRows = ownedResult.data ?? [];
  const tradeRows = tradesResult.data ?? [];

  // Index des joueurs.
  const playerMap = new Map(
    playerRows.map((player) => [
      player.id,
      {
        user_id: player.id,
        username: player.username ?? 'joueur',
        display_name: player.display_name ?? null,
      },
    ])
  );

  const players = Array.from(playerMap.values());

  // Index des cartes.
  const cardMap = new Map(
    allCards.map((card) => [
      card.id,
      {
        id: card.id,
        name: card.name,
        image_url: card.image_url,
        rarity: card.rarity,
        card_number: card.card_number,
        buyback_price: Number(card.buyback_price ?? 0),
      },
    ])
  );

  // Toutes les cartes actives disponibles pour les offres.
  const cards = allCards
    .filter((card) => card.is_active)
    .map((card) => cardMap.get(card.id))
    .filter((card): card is NonNullable<typeof card> => !!card);

  // Cartes actuellement possédées par le joueur connecté.
  const ownedCards = ownedRows
    .map((owned) => {
      const card = cardMap.get(owned.card_id);

      if (!card) return null;

      return {
        ...card,
        quantity: Number(owned.quantity ?? 0),
      };
    })
    .filter(
      (card): card is NonNullable<typeof card> => card !== null
    );

  // Charger les cartes proposées dans les échanges.
  const tradeIds = tradeRows.map((trade) => trade.id);

  let tradeItems: {
    id: string;
    trade_id: string;
    owner_id: string;
    card_id: string;
    quantity: number;
  }[] = [];

  if (tradeIds.length > 0) {
    const { data, error } = await supabase
      .from('trade_items')
      .select('id, trade_id, owner_id, card_id, quantity')
      .in('trade_id', tradeIds);

    if (error) {
      console.error('Erreur chargement des cartes échangées :', error);
    }

    tradeItems = data ?? [];
  }

  // Associer chaque carte à sa demande.
  const itemsByTrade = new Map<string, typeof tradeItems>();

  for (const item of tradeItems) {
    const existing = itemsByTrade.get(item.trade_id) ?? [];
    existing.push(item);
    itemsByTrade.set(item.trade_id, existing);
  }

  // Construire les échanges avec les noms des deux joueurs.
  const trades = tradeRows.map((trade) => {
    const proposer = playerMap.get(trade.proposer_id);
    const recipient = playerMap.get(trade.recipient_id);

    const items = (itemsByTrade.get(trade.id) ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity ?? 0),
      card: cardMap.get(item.card_id) ?? null,
    }));

    return {
      id: trade.id,
      proposer_id: trade.proposer_id,
      recipient_id: trade.recipient_id,
      status: trade.status,
      proposer_coins: Number(trade.proposer_coins ?? 0),
      recipient_coins: Number(trade.recipient_coins ?? 0),
      offer_by: trade.offer_by,
      created_at: trade.created_at,
      updated_at: trade.updated_at,
      expires_at: trade.expires_at,
      expired_at: trade.expired_at,
      items,
      proposer_username: proposer?.username ?? 'joueur',
      proposer_display_name: proposer?.display_name ?? null,
      recipient_username: recipient?.username ?? 'joueur',
      recipient_display_name: recipient?.display_name ?? null,
    };
  });

  return (
    return (
    <main className="page-container">
      <pre style={{
        background: '#222',
        color: '#fff',
        padding: '15px',
        marginBottom: '20px',
        borderRadius: '8px',
        whiteSpace: 'pre-wrap',
        fontSize: '12px'
      }}>
        {JSON.stringify({
          joueurConnecte: user.id,
          nombreEchangesRecuperes: tradeRows.length,
          erreurChargement: tradesResult.error?.message ?? null,
          echanges: tradeRows.map((trade) => ({
            id: trade.id,
            expediteur: trade.proposer_id,
            destinataire: trade.recipient_id,
            statut: trade.status
          }))
        }, null, 2)}
      </pre>
      <TradesView
        currentUserId={user.id}
        players={players}
        cards={cards}
        ownedCards={ownedCards}
        initialTrades={trades}
      />
    </main>
  );
}
