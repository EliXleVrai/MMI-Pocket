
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

type ResourceAction = 'refill_energy' | 'add_coins';

type PendingAction = {
  player: Player;
  action: ResourceAction;
};

export function PlayerManager() {
  const supabase = createClient();

  const [players, setPlayers] = useState<Player[]>([]);
  const [wallets, setWallets] = useState<Record<string, Wallet>>({});
  const [providers, setProviders] = useState<Record<string, PlayerProviders>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionPlayer, setActionPlayer] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [providerError, setProviderError] = useState('');

  async function loadPlayers() {
    setLoading(true);
    setError('');
    setProviderError('');

    const [playersResult, providersResult, walletResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, role, created_at')
        .order('created_at', { ascending: false }),

      supabase.rpc('admin_list_player_auth_providers'),

      supabase.rpc('admin_list_player_wallets'),
    ]);

    if (playersResult.error) {
      setError(playersResult.error.message);
      setLoading(false);
      return;
    }

    if (walletResult.error) {
      setError(`Erreur lors du chargement des ressources : ${walletResult.error.message}`);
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
      (providersResult.data ?? []).forEach((item: AuthProvider) => {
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

    setPlayers((playersResult.data ?? []) as Player[]);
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
      [player.username ?? '', player.display_name ?? ''].some(
        (value) => value.toLowerCase().includes(query)
      )
    );
  }, [players, search]);

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  async function confirmResourceAction() {
    if (!pendingAction) return;

    const { player, action } = pendingAction;
    const playerName = player.display_name || player.username || 'ce joueur';

    setActionPlayer(player.id);
    setError('');
    setMessage('');
    setPendingAction(null);

    const { data, error: actionError } = await supabase.rpc(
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

    if (!data || data.success !== true) {
      setError('La modification n’a pas été confirmée par Supabase.');
      setActionPlayer(null);
      return;
    }

    const updatedWallet: Wallet = {
      user_id: data.user_id,
      energy: Number(data.energy),
      max_energy: Number(data.max_energy),
      coins: Number(data.coins),
    };

    setWallets((previous) => ({
      ...previous,
      [updatedWallet.user_id]: updatedWallet,
    }));

    setMessage(
      action === 'refill_energy'
        ? `Énergie rechargée au maximum pour ${playerName}.`
        : `100 pièces ajoutées à ${playerName}.`
    );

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
          <strong>{provider === 'google' ? 'Google' : 'Discord'}</strong>
          <span>{connected ? email || 'Compte connecté' : 'Non connecté'}</span>
        </div>
      </div>
    );
  }

  const pendingPlayerName = pendingAction
    ? pendingAction.player.display_name || pendingAction.player.username || 'ce joueur'
    : '';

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
          Impossible de récupérer les comptes Google et Discord : {providerError}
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
                      <ProviderStatus provider="google" email={playerProviders.google} />
                      <ProviderStatus provider="discord" email={playerProviders.discord} />
                    </div>

                    <div className="admin-player-resources">
                      <span>
                        ⚡ Énergie :{' '}
                        <strong>
                          {wallet
                            ? `${wallet.energy} / ${wallet.max_energy}`
                            : 'Indisponible'}
                        </strong>
                      </span>

                      <span>
                        🪙 Pièces :{' '}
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
                        onClick={() =>
                          setPendingAction({ player, action: 'refill_energy' })
                        }
                      >
                        {isBusy ? 'Patiente...' : '⚡ Recharger énergie'}
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isBusy || !wallet}
                        onClick={() =>
                          setPendingAction({ player, action: 'add_coins' })
                        }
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

      {pendingAction && (
        <div
          className="admin-game-modal-overlay"
          onClick={() => setPendingAction(null)}
        >
          <div
            className="admin-game-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-game-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-game-modal-icon">
              {pendingAction.action === 'refill_energy' ? '⚡' : '🪙'}
            </div>

            <span className="admin-game-modal-eyebrow">
              ADMINISTRATION MMI POCKET
            </span>

            <h3 id="admin-game-modal-title">
              {pendingAction.action === 'refill_energy'
                ? 'Recharger l’énergie'
                : 'Ajouter des pièces'}
            </h3>

            <p>
              {pendingAction.action === 'refill_energy'
                ? `Veux-tu recharger l’énergie de ${pendingPlayerName} au maximum ?`
                : `Veux-tu ajouter 100 pièces au compte de ${pendingPlayerName} ?`}
            </p>

            <div className="admin-game-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPendingAction(null)}
              >
                Annuler
              </button>

              <button
                type="button"
                className="primary-button"
                onClick={confirmResourceAction}
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
