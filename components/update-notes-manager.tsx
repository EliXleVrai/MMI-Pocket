
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';

type NoteCategory = 'nouveaute' | 'amelioration' | 'correction';

type UpdateNote = {
  id: string;
  version: string;
  title: string;
  content: string;
  category: NoteCategory;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
};

const categoryLabels: Record<NoteCategory, string> = {
  nouveaute: 'Nouveauté',
  amelioration: 'Amélioration',
  correction: 'Correction',
};

export function UpdateNotesManager() {
  const supabase = createClient();

  const [notes, setNotes] = useState<UpdateNote[]>([]);
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoteCategory>('nouveaute');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadNotes() {
    const { data, error: fetchError } = await supabase
      .from('update_notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
      setLoading(false);
      return;
    }

    setNotes((data ?? []) as UpdateNote[]);
    setLoading(false);
  }

  useEffect(() => {
    void loadNotes();
  }, []);

  function resetForm() {
    setVersion('');
    setTitle('');
    setContent('');
    setCategory('nouveaute');
    setEditingId(null);
  }

  function startEditing(note: UpdateNote) {
    setEditingId(note.id);
    setVersion(note.version);
    setTitle(note.title);
    setContent(note.content);
    setCategory(note.category);
    setError('');
    setMessage('');

    document.getElementById('update-note-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError('');
    setMessage('');

    try {
      const cleanVersion = version.trim();
      const cleanTitle = title.trim();
      const cleanContent = content.trim();

      if (!cleanVersion || !cleanTitle || !cleanContent) {
        throw new Error('Remplis tous les champs obligatoires.');
      }

      const values = {
        version: cleanVersion,
        title: cleanTitle,
        content: cleanContent,
        category,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { error: updateError } = await supabase
          .from('update_notes')
          .update(values)
          .eq('id', editingId);

        if (updateError) throw updateError;

        setMessage('Note modifiée avec succès !');
      } else {
        const { error: insertError } = await supabase
          .from('update_notes')
          .insert(values);

        if (insertError) throw insertError;

        setMessage('Note créée en brouillon !');
      }

      resetForm();
      await loadNotes();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Une erreur est survenue.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePublication(note: UpdateNote) {
    setError('');
    setMessage('');

    const publishing = !note.is_published;

    const { error: updateError } = await supabase
      .from('update_notes')
      .update({
        is_published: publishing,
        published_at: publishing
          ? new Date().toISOString()
          : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', note.id);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setMessage(
      publishing ? 'Note publiée !' : 'Note remise en brouillon.'
    );

    await loadNotes();
  }

  async function deleteNote(note: UpdateNote) {
    const confirmed = window.confirm(
      `Supprimer définitivement la note "${note.title}" ?`
    );

    if (!confirmed) return;

    setError('');
    setMessage('');

    const { error: deleteError } = await supabase
      .from('update_notes')
      .delete()
      .eq('id', note.id);

    if (deleteError) {
      setError(deleteError.message);
      return;
    }

    if (editingId === note.id) {
      resetForm();
    }

    setMessage('Note supprimée.');
    await loadNotes();
  }

  function formatDate(date: string | null) {
    if (!date) return 'Non publiée';

    return new Date(date).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  const publishedCount = notes.filter((note) => note.is_published).length;
  const draftCount = notes.length - publishedCount;

  return (
    <section className="admin-manager">
      <div className="admin-section-heading">
        <div>
          <h2>Notes de mises à jour</h2>
          <p>
            Rédige et publie les actualités de MMI Pocket.
          </p>
        </div>

        <span>{notes.length} note(s)</span>
      </div>

      <div className="admin-stats-grid">
        <article className="admin-stat-card">
          <div className="admin-stat-top">
            <span>Publiées</span>
            <span className="admin-stat-icon">📢</span>
          </div>
          <strong>{publishedCount}</strong>
          <p>Visibles par les joueurs</p>
        </article>

        <article className="admin-stat-card">
          <div className="admin-stat-top">
            <span>Brouillons</span>
            <span className="admin-stat-icon">📝</span>
          </div>
          <strong>{draftCount}</strong>
          <p>Pas encore publiés</p>
        </article>
      </div>

      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}

      <form
        id="update-note-form"
        className="admin-manager-form"
        onSubmit={handleSubmit}
      >
        <h3>
          {editingId ? 'Modifier une note' : 'Créer une note'}
        </h3>

        <label htmlFor="update-note-version">
          Version
        </label>
        <input
          id="update-note-version"
          value={version}
          onChange={(event) => setVersion(event.target.value)}
          placeholder="Ex : 1.2.0"
          maxLength={30}
          required
        />

        <label htmlFor="update-note-title">
          Titre de la mise à jour
        </label>
        <input
          id="update-note-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Ex : Nouvelle extension disponible !"
          maxLength={150}
          required
        />

        <label htmlFor="update-note-category">
          Catégorie
        </label>
        <select
          id="update-note-category"
          value={category}
          onChange={(event) =>
            setCategory(event.target.value as NoteCategory)
          }
        >
          <option value="nouveaute">Nouveauté</option>
          <option value="amelioration">Amélioration</option>
          <option value="correction">Correction</option>
        </select>

        <label htmlFor="update-note-content">
          Description détaillée
        </label>
        <textarea
          id="update-note-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Décris les changements apportés au jeu..."
          rows={8}
          required
        />

        <div className="admin-extension-actions">
          <button type="submit" disabled={saving}>
            {saving
              ? 'Enregistrement...'
              : editingId
                ? 'Enregistrer les modifications'
                : 'Créer le brouillon'}
          </button>

          {editingId && (
            <button
              type="button"
              className="secondary-button"
              onClick={resetForm}
            >
              Annuler
            </button>
          )}
        </div>
      </form>

      <details className="admin-items-dropdown">
        <summary>
          <span>Notes existantes ({notes.length})</span>
        </summary>

        <div className="admin-items-scroll-grid">
          {loading && (
            <p className="admin-items-empty">
              Chargement des notes...
            </p>
          )}

          {!loading && notes.length === 0 && (
            <p className="admin-items-empty">
              Aucune note pour le moment.
            </p>
          )}

          {notes.map((note) => (
            <article className="admin-extension-item" key={note.id}>
              <div className="admin-extension-info">
                <strong>{note.title}</strong>
                <span>Version {note.version}</span>
                <span>{categoryLabels[note.category]}</span>
                <span>
                  {note.is_published ? 'Publiée' : 'Brouillon'}
                </span>
                <span>
                  {formatDate(note.published_at)}
                </span>
                <p>{note.content}</p>
              </div>

              <div className="admin-extension-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => startEditing(note)}
                  disabled={saving}
                >
                  Modifier
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void togglePublication(note)}
                  disabled={saving}
                >
                  {note.is_published ? 'Dépublier' : 'Publier'}
                </button>

                <button
                  type="button"
                  className="admin-delete-button"
                  onClick={() => void deleteNote(note)}
                  disabled={saving}
                >
                  Supprimer
                </button>
              </div>
            </article>
          ))}
        </div>
      </details>
    </section>
  );
}
