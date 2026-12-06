
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Snowflake,
  Sparkles,
  Check,
  Gift,
  Trophy,
  Loader2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Quest = {
  id: string;
  title: string;
  description: string;
  target_amount: number;
  snowflakes_reward: number;
  progress: number;
  is_completed: boolean;
  claimed_at: string | null;
};

export function ChristmasQuests({
  initialQuests,
  initialSnowflakes,
}: {
  initialQuests: Quest[];
  initialSnowflakes: number;
}) {
  const router = useRouter();

  const [quests, setQuests] = useState(initialQuests);
  const [snowflakes, setSnowflakes] = useState(initialSnowflakes);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const completed = quests.filter((quest) => quest.is_completed).length;
  const claimed = quests.filter((quest) => quest.claimed_at).length;

  async function claimReward(quest: Quest) {
    if (
      !quest.is_completed ||
      quest.claimed_at ||
      loadingId
    ) {
      return;
    }

    setLoadingId(quest.id);
    setError('');
    setSuccess('');

    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc(
      'claim_christmas_quest_reward',
      {
        p_player_quest_id: quest.id,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
      setLoadingId(null);
      return;
    }

    const awarded = Number(data?.snowflakes_awarded ?? 0);

    setQuests((previous) =>
      previous.map((item) =>
        item.id === quest.id
          ? { ...item, claimed_at: new Date().toISOString() }
          : item
      )
    );

    setSnowflakes((previous) => previous + awarded);

    setSuccess(`Bravo ! Tu as gagné ${awarded} flocons.`);

    setLoadingId(null);

    router.refresh();
  }

  return (
    <section className="christmas-quests">
      <header className="christmas-quests-header">
        <div>
          <span className="christmas-quests-eyebrow">
            <Sparkles size={14} />
            ÉVÉNEMENT DE NOËL 2026
          </span>

          <h1>Quêtes de Noël</h1>

          <p>
            Relève les défis du jour et gagne des flocons !
          </p>
        </div>

        <div className="christmas-quests-balance">
          <Snowflake size={25} />

          <div>
            <strong>{snowflakes.toLocaleString('fr-FR')}</strong>
            <span>Flocons</span>
          </div>
        </div>
      </header>

      <div className="christmas-quests-summary">
        <div>
          <Trophy size={21} />
          <span>
            <strong>{completed} / {quests.length}</strong>
            Quêtes terminées
          </span>
        </div>

        <div>
          <Gift size={21} />
          <span>
            <strong>{claimed} / {quests.length}</strong>
            Récompenses récupérées
          </span>
        </div>
      </div>

      <div className="christmas-quests-progress">
        <div>
          <span>Progression quotidienne</span>
          <strong>{quests.length ? Math.round((completed / quests.length) * 100) : 0}%</strong>
        </div>

        <div className="christmas-quests-progress-track">
          <span
            style={{
              width: `${quests.length ? (completed / quests.length) * 100 : 0}%`,
            }}
          />
        </div>
      </div>

      <div className="christmas-quests-list">
        {quests.map((quest, index) => {
          const progress = Math.min(
            quest.progress,
            quest.target_amount
          );

          const percentage = Math.min(
            100,
            (progress / Math.max(1, quest.target_amount)) * 100
          );

          const isClaimed = !!quest.claimed_at;
          const isLoading = loadingId === quest.id;

          return (
            <article
              key={quest.id}
              className={[
                'christmas-quest-card',
                quest.is_completed ? 'is-completed' : '',
                isClaimed ? 'is-claimed' : '',
              ].filter(Boolean).join(' ')}
            >
              <div className="christmas-quest-number">
                {isClaimed ? (
                  <Check size={23} />
                ) : (
                  <span>{index + 1}</span>
                )}
              </div>

              <div className="christmas-quest-content">
                <div className="christmas-quest-heading">
                  <div>
                    <h2>{quest.title}</h2>
                    <p>{quest.description}</p>
                  </div>

                  <span className="christmas-quest-reward">
                    <Snowflake size={15} />
                    +{quest.snowflakes_reward}
                  </span>
                </div>

                <div className="christmas-quest-progress-label">
                  <span>Progression</span>

                  <strong>
                    {progress.toLocaleString('fr-FR')} / {quest.target_amount.toLocaleString('fr-FR')}
                  </strong>
                </div>

                <div className="christmas-quest-progress-track">
                  <span style={{ width: `${percentage}%` }} />
                </div>

                <div className="christmas-quest-footer">
                  {isClaimed ? (
                    <span className="christmas-quest-status claimed">
                      <Check size={15} />
                      Récompense récupérée
                    </span>
                  ) : quest.is_completed ? (
                    <>
                      <span className="christmas-quest-status completed">
                        <Check size={15} />
                        Quête terminée
                      </span>

                      <button
                        type="button"
                        className="christmas-quest-claim"
                        onClick={() => claimReward(quest)}
                        disabled={!!loadingId}
                      >
                        {isLoading ? (
                          <>
                            <Loader2 size={16} className="christmas-quest-spinner" />
                            Récupération...
                          </>
                        ) : (
                          <>
                            <Gift size={16} />
                            Récupérer
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="christmas-quest-status pending">
                      <Sparkles size={15} />
                      En cours
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {quests.length === 0 && (
        <div className="christmas-quests-empty">
          <Gift size={32} />
          <strong>Aucune quête disponible</strong>
          <p>Reviens un peu plus tard !</p>
        </div>
      )}

      {error && (
        <div className="christmas-quests-message error">
          {error}
        </div>
      )}

      {success && (
        <div className="christmas-quests-message success">
          <Check size={17} />
          {success}
        </div>
      )}

      <footer className="christmas-quests-footer">
        <Snowflake size={17} />
        Tes quêtes sont renouvelées chaque jour à minuit.
      </footer>
    </section>
  );
}
