import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CombatAdmin } from '@/components/combat/combat-admin';
import { CombatDeckBuilder } from '@/components/combat/combat-deck-builder';

export const dynamic = 'force-dynamic';

export default async function CombatPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('username, role')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.username) redirect('/choisir-pseudo');
  if (profile.role !== 'admin') redirect('/');

  return (
    <main className="page-container">
      <span className="home-kicker">MMI POCKET / DÉVELOPPEMENT</span>
      <h1>Système de combat</h1>
      <p className="page-description">
        Configure les statistiques des cartes, crée les compétences réutilisables
        et prépare les données qui alimenteront le moteur de combat.
      </p>

      <CombatAdmin />
      <CombatDeckBuilder />
    </main>
  );
}
