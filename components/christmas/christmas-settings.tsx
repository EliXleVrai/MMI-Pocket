
'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Settings = {
  christmas_enabled: boolean;
  christmas_start: string;
  christmas_end: string;
};

export function ChristmasSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const supabase = createClient();

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('site_settings')
        .select('christmas_enabled, christmas_start, christmas_end')
        .eq('id', 1)
        .single();

      if (error) {
        setError(error.message);
      } else {
        setSettings(data);
      }

      setLoading(false);
    }

    load();
  }, []);

  async function toggleChristmas() {
    if (!settings || saving) return;

    setSaving(true);
    setError('');

    const newValue = !settings.christmas_enabled;

    const { error } = await supabase
      .from('site_settings')
      .update({
        christmas_enabled: newValue,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    if (error) {
      setError(error.message);
    } else {
      setSettings({
        ...settings,
        christmas_enabled: newValue,
      });
    }

    setSaving(false);
  }

  if (loading) {
    return (
      <section className="christmas-admin-card">
        <p>Chargement des paramètres de Noël...</p>
      </section>
    );
  }

  if (!settings) {
    return (
      <section className="christmas-admin-card">
        <h2>🎄 Événement de Noël</h2>
        <p>Impossible de charger les paramètres.</p>
        {error && <p className="christmas-admin-error">{error}</p>}
      </section>
    );
  }

  return (
    <section className="christmas-admin-card">
      <div className="christmas-admin-heading">
        <div>
          <span className="christmas-admin-eyebrow">
            ÉVÉNEMENT SAISONNIER
          </span>
          <h2>🎄 Thème de Noël</h2>
          <p>
            Active ou désactive l&apos;ambiance de Noël sur tout MMI Pocket.
          </p>
        </div>

        <span
          className={`christmas-admin-status ${
            settings.christmas_enabled ? 'is-enabled' : ''
          }`}
        >
          {settings.christmas_enabled ? 'Activé' : 'Désactivé'}
        </span>
      </div>

      <div className="christmas-admin-info">
        <div>
          <span>Période prévue</span>
          <strong>
            {new Date(settings.christmas_start + 'T12:00:00')
              .toLocaleDateString('fr-FR')}
            {' — '}
            {new Date(settings.christmas_end + 'T12:00:00')
              .toLocaleDateString('fr-FR')}
          </strong>
        </div>

        <div>
          <span>Effets</span>
          <strong>Neige sur toutes les pages</strong>
        </div>
      </div>

      <button
        type="button"
        className="christmas-admin-button"
        onClick={toggleChristmas}
        disabled={saving}
      >
        {saving
          ? 'Modification...'
          : settings.christmas_enabled
            ? 'Désactiver le thème de Noël'
            : '🎄 Activer le thème de Noël'}
      </button>

      {error && (
        <p className="christmas-admin-error">
          {error}
        </p>
      )}

      <p className="christmas-admin-footnote">
        Le thème est automatiquement désactivé visuellement en dehors
        de la période configurée.
      </p>
    </section>
  );
}
