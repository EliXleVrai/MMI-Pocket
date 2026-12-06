'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Extension = {
  id: string;
  name: string;
};

type Rarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic'
  | 'divine'
  | 'festive'
  | 'spooky';

type Genre = 'Terrain' | 'Personnage' | 'Objet';

export function CardCreator() {
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedExtensionIds, setSelectedExtensionIds] = useState<string[]>([]);
  const [rarity, setRarity] = useState<Rarity>('common');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [imagePositionX, setImagePositionX] = useState(50);
  const [imagePositionY, setImagePositionY] = useState(50);
  const [imageZoom, setImageZoom] = useState(1);
  const [loadingExtensions, setLoadingExtensions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [genre, setGenre] = useState<Genre>('Personnage');

  useEffect(() => {
    async function loadExtensions() {
      const supabase = createClient();

      const { data, error } = await supabase
        .from('extensions')
        .select('id, name')
        .eq('is_active', true)
        .order('name');

      if (error) {
        setError('Impossible de charger les extensions.');
      } else {
        setExtensions(data ?? []);
      }

      setLoadingExtensions(false);
    }

    loadExtensions();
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

  function toggleExtension(extensionId: string) {
    setSelectedExtensionIds((current) =>
      current.includes(extensionId)
        ? current.filter((id) => id !== extensionId)
        : [...current, extensionId]
    );
  }

  function handleImageChange(file: File | null) {
    setError('');
    setMessage('');

    if (!file) {
      setImageFile(null);
      return;
    }

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];

    if (!allowedTypes.includes(file.type)) {
      setError('Format invalide. Utilise PNG, JPG ou WEBP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('L’image ne doit pas dépasser 5 Mo.');
      return;
    }

    setImageFile(file);
    setImageUrl('');
    setImagePositionX(50);
    setImagePositionY(50);
    setImageZoom(1);
  }

  async function createCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (selectedExtensionIds.length === 0) {
      setError('Choisis au moins une extension.');
      return;
    }

    if (!imageFile && !imageUrl.trim()) {
      setError('Ajoute une image ou une URL.');
      return;
    }

    if (imageUrl.trim()) {
      try {
        const parsedUrl = new URL(imageUrl.trim());
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          throw new Error('URL invalide');
        }
      } catch {
        setError('Entre une URL d’image valide.');
        return;
      }
    }

    setSaving(true);

    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setError('Tu dois être connecté.');
      setSaving(false);
      return;
    }

    let finalImageUrl = imageUrl.trim() || null;

    if (imageFile) {
      const extension = imageFile.type === 'image/png'
        ? 'png'
        : imageFile.type === 'image/webp'
          ? 'webp'
          : 'jpg';

      const filePath = `${user.id}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from('card-images')
        .upload(filePath, imageFile, {
          contentType: imageFile.type,
          upsert: false,
        });

      if (uploadError) {
        setError(`Échec de l’importation : ${uploadError.message}`);
        setSaving(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('card-images')
        .getPublicUrl(filePath);

      finalImageUrl = publicUrlData.publicUrl;
    }

    // La première extension sélectionnée reste l'extension principale.
    const primaryExtensionId = selectedExtensionIds[0];

    const { data: lastCard, error: numberError } = await supabase
      .from('cards')
      .select('card_number')
      .eq('extension_id', primaryExtensionId)
      .not('card_number', 'is', null)
      .order('card_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (numberError) {
      setError('Impossible de déterminer le prochain numéro.');
      setSaving(false);
      return;
    }

    const nextNumber = (lastCard?.card_number ?? 0) + 1;

    const { data: newCard, error: insertError } = await supabase
      .from('cards')
      .insert({
        extension_id: primaryExtensionId,
        name: name.trim(),
        description: description.trim() || null,
        image_url: finalImageUrl,
        rarity,
        genre,
        card_number: nextNumber,
        is_active: true,
        image_position_x: imagePositionX,
        image_position_y: imagePositionY,
        image_zoom: imageZoom,
      })
      .select('id')
      .single();

    if (insertError || !newCard) {
      setError(
        `Impossible de créer la carte : ${insertError?.message ?? 'Erreur inconnue'}`
      );
      setSaving(false);
      return;
    }

    // Enregistre toutes les extensions associées à la carte.
    const associations = selectedExtensionIds.map((extensionId) => ({
      card_id: newCard.id,
      extension_id: extensionId,
    }));

    const { error: associationError } = await supabase
      .from('card_extensions')
      .insert(associations);

    if (associationError) {
      // On supprime la carte créée si ses associations n'ont pas pu être enregistrées.
      await supabase.from('cards').delete().eq('id', newCard.id);

      setError(
        `Impossible d'associer les extensions : ${associationError.message}`
      );
      setSaving(false);
      return;
    }

    setMessage(`Carte créée avec succès ! Numéro : ${nextNumber}`);
    setName('');
    setDescription('');
    setSelectedExtensionIds([]);
    setRarity('common');
    setGenre('Personnage');
    setImageUrl('');
    setImageFile(null);
    setImagePositionX(50);
    setImagePositionY(50);
    setImageZoom(1);

    const fileInput = document.getElementById(
      'card-image-file'
    ) as HTMLInputElement | null;

    if (fileInput) fileInput.value = '';

    setSaving(false);
  }

  return (
    <section className="profile-card">
      <h2>Créer une carte</h2>
      <p>Ajoute une nouvelle carte à une ou plusieurs extensions de MMI Pocket.</p>

      <form onSubmit={createCard} className="card-creator-form">
        <label htmlFor="card-name">Nom de la carte</label>
        <input
          id="card-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ex. Le Développeur"
          maxLength={100}
          required
        />

        <label htmlFor="card-description">Description</label>
        <textarea
          id="card-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Raconte l’histoire de cette carte..."
          rows={4}
        />

        <label htmlFor="card-genre">Genre de la carte</label>
        <select
          id="card-genre"
          value={genre}
          onChange={(event) => setGenre(event.target.value as Genre)}
        >
          <option value="Terrain">Terrain</option>
          <option value="Personnage">Personnage</option>
          <option value="Objet">Objet</option>
        </select>

        <div className="card-extension-dropdown">
          <label>Extensions de la carte</label>
        
          <details className="admin-items-dropdown">
            <summary>
              {selectedExtensionIds.length === 0
                ? 'Choisir les extensions'
                : `${selectedExtensionIds.length} extension(s) sélectionnée(s)`}
            </summary>
        
            <div className="card-extension-checkboxes">
              {loadingExtensions && <p>Chargement...</p>}
        
              {extensions.map((extension) => (
                <label key={extension.id} className="card-extension-checkbox">
                  <input
                    type="checkbox"
                    checked={selectedExtensionIds.includes(extension.id)}
                    onChange={() => toggleExtension(extension.id)}
                  />
                  <span>{extension.name}</span>
                </label>
              ))}
            </div>
          </details>
        </div>

        <small>
          Tu peux sélectionner plusieurs extensions pour partager cette carte
          entre elles. La première sélectionnée sera l’extension principale.
        </small>

        <label htmlFor="card-rarity">Rareté</label>
        <select
          id="card-rarity"
          value={rarity}
          onChange={(event) => setRarity(event.target.value as Rarity)}
        >
          <option value="common">Commune</option>
          <option value="uncommon">Peu commune</option>
          <option value="rare">Rare</option>
          <option value="epic">Épique</option>
          <option value="legendary">Légendaire</option>
          <option value="mythic">Mythique</option>
          <option value="divine">Divin</option>
          <option value="festive">Festif 🎄</option>
          <option value="spooky">Effrayant 🎃</option>
        </select>

        <label htmlFor="card-image-file">Importer une image</label>
        <input
          id="card-image-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) =>
            handleImageChange(event.target.files?.[0] ?? null)
          }
        />
        <small>PNG, JPG ou WEBP — 5 Mo maximum.</small>

        <label htmlFor="card-image-url">Ou utiliser une URL</label>
        <input
          id="card-image-url"
          type="url"
          value={imageUrl}
          onChange={(event) => {
            setImageUrl(event.target.value);
            if (event.target.value) setImageFile(null);
          }}
          placeholder="https://exemple.com/image.png"
        />

        {previewUrl && (
          <div className="card-image-preview">
            <p>Aperçu de l’illustration</p>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Aperçu de la carte"
              style={{
                objectPosition: `${imagePositionX}% ${imagePositionY}%`,
                transform: `scale(${imageZoom})`,
              }}
              onError={() => setError('Impossible de charger cette image.')}
            />

            <div className="image-framing-controls">
              <h3>Cadrage de l’image</h3>

              <label htmlFor="card-image-x">
                Position horizontale : {imagePositionX} %
              </label>
              <input
                id="card-image-x"
                type="range"
                min="0"
                max="100"
                value={imagePositionX}
                onChange={(event) =>
                  setImagePositionX(Number(event.target.value))
                }
              />

              <label htmlFor="card-image-y">
                Position verticale : {imagePositionY} %
              </label>
              <input
                id="card-image-y"
                type="range"
                min="0"
                max="100"
                value={imagePositionY}
                onChange={(event) =>
                  setImagePositionY(Number(event.target.value))
                }
              />

              <label htmlFor="card-image-zoom">
                Zoom : {imageZoom.toFixed(2)}x
              </label>
              <input
                id="card-image-zoom"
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
                className="button-secondary"
                onClick={() => {
                  setImagePositionX(50);
                  setImagePositionY(50);
                  setImageZoom(1);
                }}
              >
                Réinitialiser le cadrage
              </button>
            </div>
          </div>
        )}

        {error && <p className="form-error">{error}</p>}
        {message && <p className="form-success">{message}</p>}

        <button
          type="submit"
          className="button-primary"
          disabled={
            saving ||
            loadingExtensions ||
            extensions.length === 0 ||
            selectedExtensionIds.length === 0
          }
        >
          {saving ? 'Création en cours...' : 'Créer la carte'}
        </button>
      </form>
    </section>
  );
}
