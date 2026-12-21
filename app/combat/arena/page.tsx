import { redirect } from 'next/navigation';
import { CombatArena } from '@/components/combat/combat-arena';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function CombatArenaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase.from('profiles')
    .select('username, role').eq('id', user.id).maybeSingle();

  if (!profile?.username) redirect('/choisir-pseudo');
  if (profile.role !== 'admin') redirect('/');

  return (
    <main className="page-container">
      <span className="home-kicker">MMI POCKET / COMBAT</span>
      <h1>Arène de combat</h1>
      <p className="page-description">
        Initialise des parties de test à partir de tes decks. Chaque partie conserve
        sa propre copie des cartes, statistiques et compétences.
      </p>
      <CombatArena />
    </main>
  );
}
