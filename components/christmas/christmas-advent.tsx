
import { createClient } from '@/lib/supabase/server';
import { ChristmasAdventClient } from './christmas-advent-client';

function getParisDayNumber() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  const today = new Date(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day)
  );

  const start = new Date(2026, 11, 8);
  const difference = Math.floor(
    (today.getTime() - start.getTime()) / 86400000
  );

  return Math.max(0, Math.min(18, difference + 1));
}

export async function ChristmasAdvent() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: rewards } = await supabase
    .from('christmas_advent_rewards')
    .select('day_number, reward_type, reward_amount, reward_data')
    .order('day_number', { ascending: true });

  let claimedDays: number[] = [];
  let snowflakes = 0;

  if (user) {
    const [claimsResult, scoreResult] = await Promise.all([
      supabase
        .from('christmas_advent_claims')
        .select('day_number')
        .eq('user_id', user.id),

      supabase
        .from('christmas_player_scores')
        .select('snowflakes')
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    claimedDays = (claimsResult.data ?? []).map(
      (claim) => claim.day_number
    );

    snowflakes = scoreResult.data?.snowflakes ?? 0;
  }

  return (
    <ChristmasAdventClient
      isLoggedIn={!!user}
      currentDay={getParisDayNumber()}
      initialClaimedDays={claimedDays}
      initialSnowflakes={snowflakes}
      rewards={rewards ?? []}
    />
  );
}
