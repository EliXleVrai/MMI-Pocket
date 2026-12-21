import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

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
        Espace de conception et d’administration du futur système de combat.
        Cette section est actuellement réservée aux administrateurs.
      </p>

      <section className="profile-card">
        <h2>Fondations du combat</h2>
        <p>
          Le système est en préparation. Les cartes existantes seront
          réutilisées comme références, tandis que leurs statistiques,
          compétences et effets de combat seront définis séparément.
        </p>
      </section>

      <section className="profile-card">
        <h2>Prochaines étapes</h2>
        <ul>
          <li>Définir les statistiques et les compétences des cartes.</li>
          <li>Créer et gérer les decks de combat.</li>
          <li>Mettre en place les combats, les tours et le plateau.</li>
          <li>Ajouter les modes IA, amical et classé.</li>
        </ul>
      </section>
    </main>
  );
}
