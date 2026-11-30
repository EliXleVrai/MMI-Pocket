
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import {
  Sparkles,
  CalendarDays,
  Newspaper,
  Wrench,
  Bug,
  Rocket,
} from 'lucide-react';

type UpdateNote = {
  id: string;
  version: string;
  title: string;
  content: string;
  category: 'nouveaute' | 'amelioration' | 'correction';
  published_at: string | null;
};

const categoryConfig = {
  nouveaute: {
    label: 'Nouveauté',
    icon: Rocket,
    className: 'update-category-new',
  },
  amelioration: {
    label: 'Amélioration',
    icon: Wrench,
    className: 'update-category-improvement',
  },
  correction: {
    label: 'Correction',
    icon: Bug,
    className: 'update-category-fix',
  },
};

function formatDate(date: string | null) {
  if (!date) return '';

  return new Date(date).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export default async function UpdateNotesPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .single();

  if (!profile?.username) redirect('/choisir-pseudo');

  const { data, error } = await supabase
    .from('update_notes')
    .select('id, version, title, content, category, published_at')
    .eq('is_published', true)
    .order('published_at', { ascending: false });

  const notes = (data ?? []) as UpdateNote[];

  return (
    <main className="page-container update-notes-page">
      <header className="update-notes-header">
        <div>
          <span className="update-notes-eyebrow">
            <Sparkles size={14} /> MMI POCKET
          </span>

          <h1>Notes de mises à jour</h1>

          <p className="page-description">
            Découvre les nouveautés, améliorations et corrections
            apportées à MMI Pocket.
          </p>
        </div>

        <div className="update-notes-header-icon">
          <Newspaper size={34} />
        </div>
      </header>

      <div className="update-notes-count">
        <span>
          <Newspaper size={17} />
          Historique des mises à jour
        </span>
        <strong>{notes.length} publication(s)</strong>
      </div>

      {error ? (
        <section className="update-notes-empty">
          <Newspaper size={32} />
          <h2>Impossible de charger les notes</h2>
          <p>Une erreur est survenue pendant le chargement.</p>
        </section>
      ) : notes.length === 0 ? (
        <section className="update-notes-empty">
          <Sparkles size={34} />
          <h2>Aucune mise à jour pour le moment</h2>
          <p>
            Les prochaines nouveautés seront annoncées ici.
          </p>
        </section>
      ) : (
        <section className="update-notes-list">
          {notes.map((note) => {
            const config = categoryConfig[note.category];
            const CategoryIcon = config.icon;

            return (
              <article className="update-note-card" key={note.id}>
                <div className="update-note-top">
                  <span className="update-note-version">
                    VERSION {note.version}
                  </span>

                  <span className={`update-note-category ${config.className}`}>
                    <CategoryIcon size={14} />
                    {config.label}
                  </span>
                </div>

                <h2>{note.title}</h2>

                <div className="update-note-date">
                  <CalendarDays size={15} />
                  {formatDate(note.published_at)}
                </div>

                <div className="update-note-content">
                  {note.content}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
