
import { createClient } from '@/lib/supabase/server';
import { ChristmasQuests } from '@/components/christmas/christmas-quests';

export const dynamic = 'force-dynamic';

export default async function ChristmasQuestsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="page-container">
        <h1>Quêtes de Noël</h1>
        <p>Connecte-toi pour participer aux quêtes de Noël.</p>
      </main>
    );
  }

  // Attribution automatique des trois quêtes du jour.
  const { error: assignError } = await supabase.rpc(
    'assign_christmas_daily_quests'
  );

  if (assignError) {
    console.error('Erreur attribution des quêtes :', assignError.message);
  }

  const today = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Europe/Paris',
  });

  const [questsResult, templatesResult, scoreResult] = await Promise.all([
    supabase
      .from('christmas_player_quests')
      .select('id, quest_id, progress, is_completed, claimed_at')
      .eq('user_id', user.id)
      .eq('quest_date', today),

    supabase
      .from('christmas_quest_templates')
      .select('id, title, description, target_amount, snowflakes_reward'),

    supabase
      .from('christmas_player_scores')
      .select('snowflakes')
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  const templates = templatesResult.data ?? [];

  const quests = (questsResult.data ?? []).map((quest) => {
    const template = templates.find(
      (item) => item.id === quest.quest_id
    );

    return {
      id: quest.id,
      title: template?.title ?? 'Quête inconnue',
      description: template?.description ?? '',
      target_amount: template?.target_amount ?? 1,
      snowflakes_reward: template?.snowflakes_reward ?? 0,
      progress: quest.progress,
      is_completed: quest.is_completed,
      claimed_at: quest.claimed_at,
    };
  });

  return (
    <main className="page-container christmas-quests-page">
      <ChristmasQuests
        initialQuests={quests}
        initialSnowflakes={scoreResult.data?.snowflakes ?? 0}
      />
    </main>
  );
}
