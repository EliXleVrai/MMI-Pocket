
'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  Check,
  Gift,
  Lock,
  Snowflake,
  Sparkles,
  Coins,
  Zap,
  Package,
  Star,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type AdventReward = {
  day_number: number;
  reward_type: string;
  reward_amount: number;
  reward_data: Record<string, unknown> | null;
};

type WonCard = {
  id: string;
  name: string;
  rarity: string;
  image_url: string | null;
  booster?: string;
};

type ClaimResult = {
  success: boolean;
  day_number: number;
  reward_type: string;
  reward_amount: number;
  snowflakes_awarded: number;
  cards: WonCard[];
};

function getRewardLabel(reward: AdventReward) {
  const amount = reward.reward_amount;
  const data = reward.reward_data ?? {};

  switch (reward.reward_type) {
    case 'coins':
      return `${amount.toLocaleString('fr-FR')} pièces`;

    case 'energy':
      return `${amount} énergie${amount > 1 ? 's' : ''}`;

    case 'snowflakes':
      return `${amount} flocons bonus`;

    case 'booster':
      if (data.category === 'christmas') {
        return `${amount} booster${amount > 1 ? 's' : ''} de Noël`;
      }
      return `${amount} booster${amount > 1 ? 's' : ''} classique${amount > 1 ? 's' : ''}`;

    case 'exclusive_card':
      return data.special
        ? 'Carte exclusive spéciale'
        : 'Carte exclusive Noël 2026';

    default:
      return 'Récompense mystère';
  }
}

function getRewardIcon(type: string) {
  switch (type) {
    case 'coins':
      return Coins;
    case 'energy':
      return Zap;
    case 'snowflakes':
      return Snowflake;
    case 'booster':
      return Package;
    case 'exclusive_card':
      return Star;
    default:
      return Gift;
  }
}

export function ChristmasAdventClient({
  isLoggedIn,
  currentDay,
  initialClaimedDays,
  initialSnowflakes,
  rewards,
}: {
  isLoggedIn: boolean;
  currentDay: number;
  initialClaimedDays: number[];
  initialSnowflakes: number;
  rewards: AdventReward[];
}) {
  const [claimedDays, setClaimedDays] = useState(initialClaimedDays);
  const [snowflakes, setSnowflakes] = useState(initialSnowflakes);
  const [selectedDay, setSelectedDay] = useState<number | null>(
    currentDay > 0
      ? Math.min(
          currentDay,
          rewards.find(
            (reward) => !initialClaimedDays.includes(reward.day_number)
          )?.day_number ?? currentDay
        )
      : 1
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<ClaimResult | null>(null);

  const selectedReward = rewards.find(
    (reward) => reward.day_number === selectedDay
  );

  const isClaimed =
    selectedDay !== null && claimedDays.includes(selectedDay);

  const isAvailable =
    selectedDay !== null &&
    selectedDay <= currentDay &&
    selectedDay >= 1;

  async function claimReward() {
    if (!selectedDay || !isLoggedIn || loading) return;

    setLoading(true);
    setError('');
    setLastResult(null);

    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc(
      'claim_christmas_advent_reward',
      { p_day_number: selectedDay }
    );

    if (rpcError) {
      setError(rpcError.message);
      setLoading(false);
      return;
    }

    const result = data as ClaimResult;

    setClaimedDays((previous) => [...previous, selectedDay]);
    setLastResult(result);

    const { data: scoreData } = await supabase
      .from('christmas_player_scores')
      .select('snowflakes')
      .maybeSingle();

    if (scoreData) {
      setSnowflakes(scoreData.snowflakes);
    }

    setLoading(false);
  }

  const rewardIcon = selectedReward
    ? getRewardIcon(selectedReward.reward_type)
    : Gift;

  const RewardIcon = rewardIcon;

  return (
    <section className="christmas-advent">
      <div className="christmas-advent-heading">
        <div className="christmas-advent-title">
          <span className="christmas-advent-eyebrow">
            <Sparkles size={14} />
            ÉVÉNEMENT DE NOËL 2026
          </span>

          <h2>Calendrier de l&apos;Avent</h2>

          <p>
            Une surprise chaque jour jusqu&apos;à Noël !
          </p>
        </div>

        <div className="christmas-advent-balance">
          <Snowflake size={22} />
          <div>
            <strong>{snowflakes.toLocaleString('fr-FR')}</strong>
            <span>Flocons</span>
          </div>
        </div>
      </div>

      <div className="christmas-advent-progress">
        <div className="christmas-advent-progress-label">
          <span>Ton calendrier</span>
          <strong>
            {claimedDays.length} / 18 cases récupérées
          </strong>
        </div>

        <div className="christmas-advent-progress-track">
          <span
            style={{
              width: `${Math.min(100, (claimedDays.length / 18) * 100)}%`,
            }}
          />
        </div>
      </div>

      <div className="christmas-advent-grid">
        {Array.from({ length: 18 }, (_, index) => {
          const day = index + 1;
          const claimed = claimedDays.includes(day);
          const available = day <= currentDay;
          const selected = selectedDay === day;

          return (
            <button
              type="button"
              key={day}
              className={[
                'christmas-advent-day',
                claimed ? 'is-claimed' : '',
                !available ? 'is-locked' : '',
                selected ? 'is-selected' : '',
                day === 18 ? 'is-special' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => {
                setSelectedDay(day);
                setError('');
                setLastResult(null);
              }}
              aria-label={`Case ${day}${claimed ? ', récupérée' : !available ? ', verrouillée' : ''}`}
            >
              <span className="christmas-advent-day-number">
                {day}
              </span>

              <span className="christmas-advent-day-icon">
                {claimed ? (
                  <Check size={23} />
                ) : !available ? (
                  <Lock size={19} />
                ) : (
                  <Gift size={23} />
                )}
              </span>

              <span className="christmas-advent-day-status">
                {claimed ? 'Obtenue' : !available ? 'Verrouillée' : 'Ouvrir'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="christmas-advent-detail">
        {selectedReward ? (
          <>
            <div className="christmas-advent-detail-icon">
              <RewardIcon size={28} />
            </div>

            <div className="christmas-advent-detail-content">
              <span className="christmas-advent-detail-eyebrow">
                CASE {selectedReward.day_number}
              </span>

              <h3>{getRewardLabel(selectedReward)}</h3>

              <p>
                {isClaimed
                  ? 'Cette récompense a déjà été récupérée.'
                  : isAvailable
                    ? 'Ta surprise du jour est prête à être découverte !'
                    : `Rendez-vous le ${selectedReward.day_number + 7} décembre pour découvrir cette surprise.`}
              </p>
            </div>

            {isClaimed ? (
              <span className="christmas-advent-claimed-badge">
                <Check size={16} /> Récupérée
              </span>
            ) : (
              <button
                type="button"
                className="christmas-advent-claim-button"
                onClick={claimReward}
                disabled={!isLoggedIn || !isAvailable || loading}
              >
                {loading ? (
                  'Ouverture...'
                ) : !isLoggedIn ? (
                  'Connexion requise'
                ) : !isAvailable ? (
                  'Pas encore disponible'
                ) : (
                  <>
                    <Gift size={17} />
                    Récupérer
                  </>
                )}
              </button>
            )}
          </>
        ) : (
          <p className="christmas-advent-empty">
            Sélectionne une case pour découvrir sa récompense.
          </p>
        )}
      </div>

      {error && (
        <div className="christmas-advent-error">
          {error}
        </div>
      )}

      {lastResult && (
        <div className="christmas-advent-result">
          <div className="christmas-advent-result-heading">
            <span className="christmas-advent-result-icon">
              <Gift size={22} />
            </span>
            <div>
              <strong>Récompense récupérée !</strong>
              <span>
                +{lastResult.snowflakes_awarded} flocons du calendrier
              </span>
            </div>
          </div>

          {lastResult.reward_type === 'booster' && (
            <div className="christmas-advent-booster-notice">
              <p>🎁 Tes boosters ont été ajoutés à ton inventaire. Tu pourras les ouvrir gratuitement quand tu le souhaites.</p>
              <Link href="/inventaire">Voir mon inventaire →</Link>
            </div>
          )}

          {lastResult.cards.length > 0 && (
            <div className="christmas-advent-won-cards">
              {lastResult.cards.map((card, index) => (
                <div
                  className="christmas-advent-won-card"
                  key={`${card.id}-${index}`}
                >
                  {card.image_url ? (
                    <img src={card.image_url} alt={card.name} />
                  ) : (
                    <div className="christmas-advent-won-card-placeholder">
                      <Star size={24} />
                    </div>
                  )}

                  <strong>{card.name}</strong>
                  <span>{card.rarity}</span>
                  {card.booster && <small>{card.booster}</small>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
