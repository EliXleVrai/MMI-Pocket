
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';

type Extension = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover_url: string | null;
  is_active: boolean;
  created_at: string;
  image_position_x: number;
  image_position_y: number;
  image_zoom: number;
};

export function ExtensionManager() {
  const supabase = createClient();

  const [extensions, setExtensions] = useState<Extension[]>([]);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');

  const [imagePositionX, setImagePositionX] = useState(50);
  const [imagePositionY, setImagePositionY] = useState(50);
  const [imageZoom, setImageZoom] = useState(1);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void loadExtensions();
  }, []);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(imageUrl.trim());
      return;
    }

    const objectUrl = URL.createObjectURL(imageFile);
    setPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile, imageUrl]);

  async function loadExtensions() {
    const { data, error: fetchError } = await supabase
      .from('extensions')
      .select(
        'id, name, slug, description, cover_url, is_active, created_at, image_position_x, image_position_y, image_zoom'
      )
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
      return;
    }

    setExtensions((data ?? []) as Extension[]);
  }

  function createSlug(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function resetForm() {
    setName('');
    setDescription('');
    setImageUrl('');
    setImageFile(null);

    setImagePositionX(50);
    setImagePositionY(50);
    setImageZoom(1);

    setEditingId(null);
    setError('');
    setMessage('');
  }

  function handleImageChange(file: File | null) {
    setError('');
    setMessage('');

    if (!file) {
      setImageFile(null);
      return;
    }

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Format accepté : PNG, JPG ou WEBP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('L’image ne doit pas dépasser 5 Mo.');
      return;
    }

    setImageFile(file);
    setImageUrl('');
  }

  function startEditing(extension: Extension) {
    setEditingId(extension.id);
    setName(extension.name);
    setDescription(extension.description ?? '');
    setImageUrl(extension.cover_url ?? '');
    setImageFile(null);

    setImagePositionX(extension.image_position_x ?? 50);
    setImagePositionY(extension.image_position_y ?? 50);
    setImageZoom(extension.image_zoom ?? 1);

    setError('');
    setMessage('');

    document.getElementById('extension-manager-form')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const cleanName = name.trim();

      if (!cleanName) {
        throw new Error('Le nom de l’extension est obligatoire.');
      }

      if (imageUrl.trim()) {
        try {
          const parsed = new URL(imageUrl.trim());

          if (!['http:', 'https:'].includes(parsed.protocol)) {
            throw new Error();
          }
        } catch {
          throw new Error('Entre une URL d’image valide.');
        }
      }

      let coverUrl = imageUrl.trim() || null;

      if (imageFile) {
        const fileExtension =
          imageFile.type === 'image/png'
            ? 'png'
            : imageFile.type === 'image/webp'
              ? 'webp'
              : 'jpg';

        const filePath =
          `extensions/${crypto.randomUUID()}.${fileExtension}`;

        const { error: uploadError } = await supabase.storage
          .from('card-images')
          .upload(filePath, imageFile, {
            cacheControl: '3600',
            upsert: false,
            contentType: imageFile.type,
          });

        if (uploadError) throw uploadError;

        const { data: publicUrl } = supabase.storage
          .from('card-images')
          .getPublicUrl(filePath);

        coverUrl = publicUrl.publicUrl;
      }

      const baseSlug = createSlug(cleanName);

      if (!baseSlug) {
        throw new Error(
          'Le nom ne permet pas de créer un identifiant valide.'
        );
      }

      let slug = baseSlug;
      let suffix = 2;

      while (true) {
        let query = supabase
          .from('extensions')
          .select('id')
          .eq('slug', slug);

        if (editingId) {
          query = query.neq('id', editingId);
        }

        const { data: existing, error: checkError } =
          await query.maybeSingle();

        if (checkError) throw checkError;
        if (!existing) break;

        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const values = {
        name: cleanName,
        slug,
        description: description.trim() || null,
        cover_url: coverUrl,
        image_position_x: imagePositionX,
        image_position_y: imagePositionY,
        image_zoom: imageZoom,
      };

      if (editingId) {
        const { error: updateError } = await supabase
          .from('extensions')
          .update(values)
          .eq('id', editingId);

        if (updateError) throw updateError;

        setMessage('Extension modifiée avec succès !');
      } else {
        const { error: insertError } = await supabase
          .from('extensions')
          .insert({
            ...values,
            is_active: true,
          });

        if (insertError) throw insertError;

        setMessage('Extension créée avec succès !');
      }

      resetForm();
      await loadExtensions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function toggleExtension(extension: Extension) {
    setError('');
    setMessage('');

    const { error: updateError } = await supabase
      .from('extensions')
      .update({ is_active: !extension.is_active })
      .eq('id', extension.id);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setMessage(
      extension.is_active
        ? 'Extension désactivée.'
        : 'Extension activée.'
    );

    await loadExtensions();
  }

  async function deleteExtension(extension: Extension) {
    const confirmed = window.confirm(
      `Supprimer définitivement l'extension "${extension.name}" ?\n\nCette opération peut également supprimer ses cartes et ses boosters si aucune donnée ne les référence.`
    );

    if (!confirmed) return;

    setError('');
    setMessage('');
    setLoading(true);

    try {
      const { error: deleteError } = await supabase
        .from('extensions')
        .delete()
        .eq('id', extension.id);

      if (deleteError) {
        throw new Error(
          'Suppression impossible : cette extension possède probablement des cartes ou des boosters utilisés dans l’historique ou les collections des joueurs. Désactive-la plutôt que de perdre ces données.'
        );
      }

      if (editingId === extension.id) {
        resetForm();
      }

      setMessage('Extension supprimée.');
      await loadExtensions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur de suppression.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="admin-manager">
      <div className="admin-section-heading">
        <div>
          <h2>Extensions</h2>
          <p>Crée et gère les différentes collections de cartes.</p>
        </div>

        <span>{extensions.length} extension(s)</span>
      </div>

      <form
        id="extension-manager-form"
        className="admin-manager-form"
        onSubmit={handleSubmit}
      >
        <h3>
          {editingId ? 'Modifier une extension' : 'Créer une extension'}
        </h3>

        <label>
          Nom de l’extension
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex : MMI — Première année"
            required
          />
        </label>

        <label>
          Description
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Présente cette extension..."
            rows={3}
          />
        </label>

        <div className="admin-extension-image-section">
          <h4>Image de couverture</h4>

          <label htmlFor="extension-image-url">
            URL de l’image
          </label>

          <input
            id="extension-image-url"
            type="url"
            value={imageUrl}
            onChange={(event) => {
              setImageUrl(event.target.value);
              if (event.target.value) setImageFile(null);
            }}
            placeholder="https://..."
          />

          <label htmlFor="extension-image-file">
            Ou importer une image depuis ton appareil
          </label>

          <input
            id="extension-image-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) =>
              handleImageChange(event.target.files?.[0] ?? null)
            }
          />

          <small>PNG, JPG ou WEBP — 5 Mo maximum.</small>

          {imageFile && (
            <p className="admin-file-name">
              Image sélectionnée : {imageFile.name}
            </p>
          )}

          {previewUrl && (
            <>
              <div className="card-image-adjustments">
                <h4>Réglage de l&apos;image</h4>

                <label>
                  Position horizontale : {imagePositionX} %
                </label>

                <input
                  type="range"
                  min="0"
                  max="100"
                  value={imagePositionX}
                  onChange={(event) =>
                    setImagePositionX(Number(event.target.value))
                  }
                />

                <label>
                  Position verticale : {imagePositionY} %
                </label>

                <input
                  type="range"
                  min="0"
                  max="100"
                  value={imagePositionY}
                  onChange={(event) =>
                    setImagePositionY(Number(event.target.value))
                  }
                />

                <label>
                  Zoom : {imageZoom.toFixed(2)}x
                </label>

                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.05"
                  value={imageZoom}
                  onChange={(event) =>
                    setImageZoom(Number(event.target.value))
                  }
                />

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setImagePositionX(50);
                    setImagePositionY(50);
                    setImageZoom(1);
                  }}
                >
                  Réinitialiser le cadrage
                </button>
              </div>

              <div className="card-image-preview">
                <p>Aperçu de la couverture</p>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Aperçu de la couverture"
                  style={{
                    objectFit: 'cover',
                    objectPosition: `${imagePositionX}% ${imagePositionY}%`,
                    transform: `scale(${imageZoom})`,
                  }}
                />
              </div>
            </>
          )}
        </div>

        <button type="submit" disabled={loading}>
          {loading
            ? 'Enregistrement...'
            : editingId
              ? 'Enregistrer les modifications'
              : 'Créer l’extension'}
        </button>

        {editingId && (
          <button
            type="button"
            className="secondary-button"
            onClick={resetForm}
            disabled={loading}
          >
            Annuler la modification
          </button>
        )}

        {error && <p className="form-error">{error}</p>}
        {message && <p className="form-success">{message}</p>}
      </form>

      <details className="admin-items-dropdown">
        <summary>
          <span>Extensions existantes ({extensions.length})</span>
        </summary>

        <div className="admin-items-scroll-grid">
          {extensions.length === 0 && (
            <p className="admin-items-empty">
              Aucune extension pour le moment.
            </p>
          )}

          {extensions.map((extension) => (
            <article className="admin-extension-item" key={extension.id}>
              {extension.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={extension.cover_url}
                  alt={extension.name}
                  className="admin-extension-thumbnail"
                  style={{
                    objectPosition: `${extension.image_position_x ?? 50}% ${extension.image_position_y ?? 50}%`,
                    transform: `scale(${extension.image_zoom ?? 1})`,
                  }}
                />
              ) : (
                <div className="admin-extension-placeholder">MMI</div>
              )}

              <div className="admin-extension-info">
                <strong>{extension.name}</strong>
                <span>{extension.slug}</span>
                <span>
                  {extension.is_active ? 'Active' : 'Désactivée'}
                </span>
              </div>

              <div className="admin-extension-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => startEditing(extension)}
                  disabled={loading}
                >
                  Modifier
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void toggleExtension(extension)}
                  disabled={loading}
                >
                  {extension.is_active ? 'Désactiver' : 'Activer'}
                </button>

                <button
                  type="button"
                  className="admin-delete-button"
                  onClick={() => void deleteExtension(extension)}
                  disabled={loading}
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
