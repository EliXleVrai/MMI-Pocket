'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Player = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  created_at: string;
};

type Wallet = {
  user_id: string;
  energy: number;
  max_energy: number;
  coins: number;
};

type AuthProvider = {
  user_id: string;
  provider: string;
  email: string | null;
};

type PlayerProviders = {
  google?: string | null;
  discord?: string | null;
};

export function PlayerManager() {
  const supabase = createClient();

  const [players, setPlayers] = useState<Player[]>([]);
  const [wallets, setWallets] = useState<Record<string, Wallet>>({});
  const [providers, setProviders] = useState<Record<string, PlayerProviders>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionPlayer, setActionPlayer] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [providerError, setProviderError] = useState('');

  async function loadPlayers() {
    setLoading(true);
    setError('');
    setProviderError('');

    const [playersResult, providersResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, role, created_at')
        .order('created_at', { ascending: false }),

      supabase.rpc('admin_list_player_auth_providers'),
    ]);

    if (playersResult.error) {
      setError(playersResult.error.message);
      setLoading(false);
      return;
    }

    const playerList = (playersResult.data ?? []) as Player[];

    // Les portefeuilles sont privés : chaque joueur ne peut lire que le sien.
    // On récupère donc les ressources via une fonction réservée aux admins.
    const walletResult = await supabase.rpc('admin_list_player_wallets');

    if (walletResult.error) {
      setError(
        `Impossible de récupérer les portefeuilles : ${walletResult.error.message}`
      );
      setLoading(false);
      return;
    }

    const walletMap: Record<string, Wallet> = {};

    (walletResult.data ?? []).forEach((wallet: Wallet) => {
      walletMap[wallet.user_id] = wallet;
    });

    const providerMap: Record<string, PlayerProviders> = {};

    if (providersResult.error) {
      setProviderError(providersResult.error.message);
    } else {
      const authProviders = (providersResult.data ?? []) as AuthProvider[];

      authProviders.forEach((item) => {
        if (!providerMap[item.user_id]) {
          providerMap[item.user_id] = {};
        }

        if (item.provider === 'google') {
          providerMap[item.user_id].google = item.email;
        }

        if (item.provider === 'discord') {
          providerMap[item.user_id].discord = item.email;
        }
      });
    }

    setPlayers(playerList);
    setWallets(walletMap);
    setProviders(providerMap);
    setLoading(false);
  }

  useEffect(() => {
    loadPlayers();
  }, []);

  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return players;

    return players.filter((player) =>
      [
        player.username ?? '',
        player.display_name ?? '',
      ].some((value) => value.toLowerCase().includes(query))
    );
  }, [players, search]);

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  async function updateResources(player: Player, action: 'refill_energy' | 'add_coins') {
    const playerName = player.display_name || player.username || 'ce joueur';

    const confirmation = action === 'refill_energy'
      ? `Recharger l'énergie de ${playerName} au maximum ?`
      : `Ajouter 100 pièces à ${playerName} ?`;

    if (!window.confirm(confirmation)) return;

    setActionPlayer(player.id);
    setError('');
    setMessage('');

    const { error: actionError } = await supabase.rpc(
      'admin_update_player_resources',
      {
        p_user_id: player.id,
        p_action: action,
      }
    );

    if (actionError) {
      setError(`Action impossible : ${actionError.message}`);
      setActionPlayer(null);
      return;
    }

    setMessage(
      action === 'refill_energy'
        ? `Énergie rechargée pour ${playerName}.`
        : `100 pièces ajoutées à ${playerName}.`
    );

    await loadPlayers();
    setActionPlayer(null);
  }

  function ProviderStatus({
    provider,
    email,
  }: {
    provider: 'google' | 'discord';
    email?: string | null;
  }) {
    const connected = email !== undefined;

    return (
      <div
        className={`admin-provider-status ${
          connected ? 'is-connected' : 'is-disconnected'
        }`}
      >
        <span className="admin-provider-dot" />

        <div>
          <strong>
            {provider === 'google' ? 'Google' : 'Discord'}
          </strong>

          <span>
            {connected
              ? email || 'Compte connecté'
              : 'Non connecté'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <section className="admin-manager">
      <div className="admin-section-heading">
        <div>
          <h2>Joueurs</h2>
          <p>Consulte les comptes et gère leurs ressources.</p>
        </div>

        <span>{players.length} joueur(s)</span>
      </div>

      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Rechercher un pseudo..."
        aria-label="Rechercher un joueur"
      />

      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}

      {providerError && (
        <p className="form-error">
          Impossible de récupérer les comptes Google et Discord :
          {' '}{providerError}
        </p>
      )}

      {loading && <p>Chargement des joueurs...</p>}

      {!loading && filteredPlayers.length === 0 && (
        <p>Aucun joueur trouvé.</p>
      )}

      {!loading && filteredPlayers.length > 0 && (
        <details className="admin-items-dropdown">
          <summary>
            <span>Afficher les joueurs</span>
            <span>{filteredPlayers.length} joueur(s)</span>
          </summary>

          <div className="admin-player-list admin-items-scroll-grid">
            {filteredPlayers.map((player) => {
              const playerProviders = providers[player.id] ?? {};
              const wallet = wallets[player.id];
              const isBusy = actionPlayer === player.id;

              return (
                <article className="admin-player-item" key={player.id}>
                  <div className="admin-player-avatar">
                    {player.avatar_url ? (
                      <img
                        src={player.avatar_url}
                        alt={`Photo de ${player.display_name || player.username || 'ce joueur'}`}
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                    ) : (
                      (player.username ?? '?').charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="admin-player-info">
                    <strong>
                      {player.display_name || player.username || 'Sans pseudo'}
                    </strong>

                    <span>@{player.username || 'non défini'}</span>

                    <span>Inscrit le {formatDate(player.created_at)}</span>

                    <div className="admin-player-providers">
                      <ProviderStatus
                        provider="google"
                        email={playerProviders.google}
                      />

                      <ProviderStatus
                        provider="discord"
                        email={playerProviders.discord}
                      />
                    </div>

                    <div className="admin-player-resources">
                      <span>
                        ⚡ Énergie : {' '}
                        <strong>
                          {wallet
                            ? `${wallet.energy} / ${wallet.max_energy}`
                            : 'Indisponible'}
                        </strong>
                      </span>

                      <span>
                        🪙 Pièces : {' '}
                        <strong>
                          {wallet
                            ? Number(wallet.coins).toLocaleString('fr-FR')
                            : 'Indisponible'}
                        </strong>
                      </span>
                    </div>

                    <div className="admin-extension-actions admin-player-resource-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isBusy || !wallet}
                        onClick={() => updateResources(player, 'refill_energy')}
                      >
                        {isBusy ? 'Patiente...' : '⚡ Recharger énergie'}
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isBusy || !wallet}
                        onClick={() => updateResources(player, 'add_coins')}
                      >
                        {isBusy ? 'Patiente...' : '🪙 +100 pièces'}
                      </button>
                    </div>
                  </div>

                  <span
                    className={
                      player.role === 'admin'
                        ? 'admin-player-role is-admin'
                        : 'admin-player-role'
                    }
                  >
                    {player.role === 'admin' ? 'Administrateur' : 'Joueur'}
                  </span>
                </article>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}
