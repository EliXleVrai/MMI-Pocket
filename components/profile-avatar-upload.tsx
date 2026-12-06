'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type ProfileAvatarUploadProps = {
  initialAvatarUrl: string | null;
};

export function ProfileAvatarUpload({
  initialAvatarUrl,
}: ProfileAvatarUploadProps) {
  const router = useRouter();

  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState(initialAvatarUrl ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl(avatarUrl);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [file, avatarUrl]);

  function handleFileChange(selectedFile?: File) {
    setError('');
    setSuccess('');

    if (!selectedFile) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selectedFile.type)) {
      setError('Format invalide. Utilise PNG, JPG ou WEBP.');
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setError('La photo ne doit pas dépasser 5 Mo.');
      return;
    }

    setFile(selectedFile);
  }

  async function saveAvatar() {
    if (!file) {
      setError('Choisis d’abord une photo.');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setError('Tu dois être connecté.');
      setLoading(false);
      return;
    }

    const extension =
      file.type === 'image/png'
        ? 'png'
        : file.type === 'image/webp'
          ? 'webp'
          : 'jpg';

    const filePath = `avatars/${user.id}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from('card-images')
      .upload(filePath, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      setError(`Erreur lors de l'importation : ${uploadError.message}`);
      setLoading(false);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from('card-images')
      .getPublicUrl(filePath);

    const newAvatarUrl = publicUrlData.publicUrl;

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: newAvatarUrl })
      .eq('id', user.id);

    if (updateError) {
      setError(`Impossible d'enregistrer la photo : ${updateError.message}`);
      setLoading(false);
      return;
    }

    setAvatarUrl(newAvatarUrl);
    setFile(null);
    setSuccess('Ta photo de profil a bien été mise à jour !');
    setLoading(false);

    router.refresh();
  }

  return (
    <section className="profile-avatar-upload">
      <div className="profile-avatar-upload-preview">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Photo de profil" />
        ) : (
          <span>👤</span>
        )}
      </div>

      <div className="profile-avatar-upload-content">
        <h3>Ma photo de profil</h3>

        <p>
          Choisis une image pour personnaliser ton avatar.
          Elle sera visible sur ton profil.
        </p>

        <label
          htmlFor="profile-avatar-file"
          className="button-secondary profile-avatar-select"
        >
          Choisir une photo
        </label>

        <input
          id="profile-avatar-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) =>
            handleFileChange(event.target.files?.[0])
          }
          hidden
        />

        <small>PNG, JPG ou WEBP · 5 Mo maximum</small>

        {file && (
          <button
            type="button"
            className="button-primary"
            onClick={saveAvatar}
            disabled={loading}
          >
            {loading ? 'Enregistrement...' : 'Enregistrer la photo'}
          </button>
        )}

        {error && <p className="form-error">{error}</p>}
        {success && <p className="form-success">{success}</p>}
      </div>
    </section>
  );
}
