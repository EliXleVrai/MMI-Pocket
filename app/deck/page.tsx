import { redirect } from 'next/navigation';
import { CombatDeckBuilder } from '@/components/combat/combat-deck-builder';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function DeckPage() {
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
      <h1>Mes decks</h1>
      <p className="page-description">
        Compose tes decks à partir des cartes de ta collection et vérifie leur
        composition avant de les utiliser en combat.
      </p>
      <CombatDeckBuilder />
    </main>
  );
}
