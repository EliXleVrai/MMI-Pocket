
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import {
  Trophy,
  Medal,
  Crown,
  Snowflake,
  Gift,
  Sparkles,
  User,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type Player = {
  user_id: string;
  snowflakes: number;
  updated_at: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

function formatNumber(value: number) {
  return Number(value ?? 0).toLocaleString('fr-FR');
}

function Avatar({
  url,
  name,
}: {
  url: string | null;
  name: string;
}) {
  return (
    <div className="christmas-ranking-avatar">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`Photo de ${name}`} />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
}

export default async function ChristmasRankingPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const [profileResult, scoresResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('username')
      .eq('id', user.id)
      .single(),

    supabase
      .from('christmas_player_scores')
      .select('user_id, snowflakes, updated_at')
      .order('snowflakes', { ascending: false })
      .order('updated_at', { ascending: true }),
  ]);

  if (!profileResult.data?.username) {
    redirect('/choisir-pseudo');
  }

  if (scoresResult.error) {
    console.error(
      'Erreur classement Noël :',
      scoresResult.error.message
    );
  }

  const scores = scoresResult.data ?? [];
  const playerIds = scores.map((item) => item.user_id);

  const { data: profiles } = playerIds.length
    ? await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', playerIds)
    : { data: [] };

  const profileMap = new Map(
    (profiles ?? []).map((profile) => [
      profile.id,
      profile,
    ])
  );

  const players: Player[] = scores
    .map((score) => {
      const profile = profileMap.get(score.user_id);

      if (!profile) return null;

      return {
        user_id: score.user_id,
        snowflakes: score.snowflakes,
        updated_at: score.updated_at,
        username: profile.username,
        display_name: profile.display_name,
        avatar_url: profile.avatar_url,
      };
    })
    .filter((player): player is Player => player !== null);

  const currentIndex = players.findIndex(
    (player) => player.user_id === user.id
  );

  const currentPlayer =
    currentIndex >= 0 ? players[currentIndex] : null;

  const topThree = players.slice(0, 3);

  return (
    <main className="page-container christmas-ranking">
      <header className="christmas-ranking-header">
        <div>
          <span className="christmas-ranking-eyebrow">
            <Sparkles size={14} />
            ÉVÉNEMENT DE NOËL 2026
          </span>

          <h1>
            Classement <span>Flocon</span>
          </h1>

          <p>
            Collectionne des flocons, grimpe dans le classement
            et tente de remporter les récompenses de Noël !
          </p>
        </div>

        <div className="christmas-ranking-total">
          <Trophy size={23} />
          <strong>{players.length}</strong>
          <span>joueurs classés</span>
        </div>
      </header>

      <section className="christmas-ranking-rewards">
        <div className="christmas-ranking-section-title">
          <div>
            <span>RÉCOMPENSES FINALES</span>
            <h2>Les cadeaux à gagner</h2>
          </div>
          <Gift size={24} />
        </div>

        <div className="christmas-rewards-grid">
          <article>
            <Crown size={24} />
            <strong>1er</strong>
            <span>5 boosters Noël</span>
            <small>+ 2 000 pièces</small>
          </article>

          <article>
            <Medal size={23} />
            <strong>2e</strong>
            <span>3 boosters Noël</span>
            <small>+ 1 000 pièces</small>
          </article>

          <article>
            <Medal size={23} />
            <strong>3e</strong>
            <span>3 boosters Noël</span>
          </article>

          <article>
            <Gift size={22} />
            <strong>4e – 5e</strong>
            <span>1 booster Noël</span>
          </article>

          <article>
            <Snowflake size={22} />
            <strong>6e – 15e</strong>
            <span>500 pièces</span>
          </article>

          <article>
            <Snowflake size={22} />
            <strong>16e – 25e</strong>
            <span>200 pièces</span>
          </article>

          <article>
            <Snowflake size={22} />
            <strong>26e et +</strong>
            <span>100 pièces</span>
          </article>
        </div>
      </section>

      {scoresResult.error ? (
        <section className="christmas-ranking-empty">
          <Trophy size={30} />
          <h2>Impossible de charger le classement</h2>
          <p>
            {scoresResult.error?.message || 'Erreur inconnue'}
          </p>    
        </section>
      ) : players.length === 0 ? (
        <section className="christmas-ranking-empty">
          <Snowflake size={32} />
          <h2>Le classement est encore vide</h2>
          <p>
            Ouvre des boosters et accomplis des quêtes
            pour gagner tes premiers flocons !
          </p>
        </section>
      ) : (
        <>
          <section className="christmas-ranking-podium-section">
            <div className="christmas-ranking-section-title">
              <div>
                <span>LES MEILLEURS JOUEURS</span>
                <h2>Le podium</h2>
              </div>
              <Trophy size={24} />
            </div>

            <div className="christmas-ranking-podium">
              {topThree[1] && (
                <article className="christmas-podium-player second">
                  <div className="christmas-podium-medal">
                    <Medal size={25} />
                  </div>
                  <span className="christmas-podium-position">2e PLACE</span>
                  <Avatar
                    url={topThree[1].avatar_url}
                    name={topThree[1].display_name || topThree[1].username}
                  />
                  <strong>
                    {topThree[1].display_name || topThree[1].username}
                  </strong>
                  <small>@{topThree[1].username}</small>
                  <div className="christmas-podium-score">
                    <Snowflake size={15} />
                    {formatNumber(topThree[1].snowflakes)}
                  </div>
                  <div className="christmas-podium-base">2</div>
                </article>
              )}

              {topThree[0] && (
                <article className="christmas-podium-player first">
                  <div className="christmas-podium-crown">
                    <Crown size={25} />
                  </div>
                  <span className="christmas-podium-position">1re PLACE</span>
                  <Avatar
                    url={topThree[0].avatar_url}
                    name={topThree[0].display_name || topThree[0].username}
                  />
                  <strong>
                    {topThree[0].display_name || topThree[0].username}
                  </strong>
                  <small>@{topThree[0].username}</small>
                  <div className="christmas-podium-score">
                    <Snowflake size={15} />
                    {formatNumber(topThree[0].snowflakes)}
                  </div>
                  <div className="christmas-podium-base">1</div>
                </article>
              )}

              {topThree[2] && (
                <article className="christmas-podium-player third">
                  <div className="christmas-podium-medal">
                    <Medal size={25} />
                  </div>
                  <span className="christmas-podium-position">3e PLACE</span>
                  <Avatar
                    url={topThree[2].avatar_url}
                    name={topThree[2].display_name || topThree[2].username}
                  />
                  <strong>
                    {topThree[2].display_name || topThree[2].username}
                  </strong>
                  <small>@{topThree[2].username}</small>
                  <div className="christmas-podium-score">
                    <Snowflake size={15} />
                    {formatNumber(topThree[2].snowflakes)}
                  </div>
                  <div className="christmas-podium-base">3</div>
                </article>
              )}
            </div>
          </section>

          <section className="christmas-ranking-list-section">
            <div className="christmas-ranking-section-title">
              <div>
                <span>TOUS LES PARTICIPANTS</span>
                <h2>Classement général</h2>
              </div>
              <span className="christmas-ranking-count">
                {players.length} joueurs
              </span>
            </div>

            <div className="christmas-ranking-list">
              <div className="christmas-ranking-list-head">
                <span>RANG</span>
                <span>JOUEUR</span>
                <span>FLOCONS</span>
              </div>

              {players.map((player, index) => {
                const isCurrent = player.user_id === user.id;
                const name = player.display_name || player.username;

                return (
                  <div
                    key={player.user_id}
                    className={`christmas-ranking-row ${
                      isCurrent ? 'is-current' : ''
                    }`}
                  >
                    <strong className="christmas-ranking-rank">
                      {index === 0 ? <Crown size={19} /> :
                       index === 1 ? <Medal size={19} /> :
                       index === 2 ? <Medal size={19} /> :
                       `#${index + 1}`}
                    </strong>

                    <div className="christmas-ranking-player">
                      <Avatar url={player.avatar_url} name={name} />
                      <div>
                        <strong>
                          {name}
                          {isCurrent && (
                            <span className="christmas-ranking-you">TOI</span>
                          )}
                        </strong>
                        <small>@{player.username}</small>
                      </div>
                    </div>

                    <strong className="christmas-ranking-score">
                      <Snowflake size={16} />
                      {formatNumber(player.snowflakes)}
                    </strong>
                  </div>
                );
              })}
            </div>
          </section>

          {currentPlayer && (
            <section className="christmas-ranking-my-position">
              <div className="christmas-ranking-my-icon">
                <User size={22} />
              </div>
              <div>
                <span>TA POSITION</span>
                <strong>
                  {currentPlayer.display_name || currentPlayer.username}
                </strong>
                <small>
                  {formatNumber(currentPlayer.snowflakes)} flocons
                </small>
              </div>
              <div className="christmas-ranking-my-rank">
                <span>RANG</span>
                <strong>#{currentIndex + 1}</strong>
              </div>
            </section>
          )}
        </>
      )}

      <footer className="christmas-ranking-footer">
        <Snowflake size={17} />
        Le classement sera clôturé le 25 décembre 2026.
      </footer>
    </main>
  );
}
