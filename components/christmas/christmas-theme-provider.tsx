
'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';

type ChristmasSettings = {
  christmas_enabled: boolean;
  christmas_start: string;
  christmas_end: string;
};

function isChristmasActive(settings: ChristmasSettings | null) {
  if (!settings?.christmas_enabled) return false;

  const today = new Date();
  const localDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');

  return (
    localDate >= settings.christmas_start &&
    localDate <= settings.christmas_end
  );
}

function Snowfall() {
  const flakes = Array.from({ length: 32 }, (_, index) => ({
    id: index,
    left: `${(index * 37 + 11) % 100}%`,
    delay: `${-((index * 7) % 18)}s`,
    duration: `${12 + ((index * 13) % 13)}s`,
    size: `${3 + ((index * 11) % 6)}px`,
    opacity: 0.3 + ((index * 7) % 6) / 10,
  }));

  return (
    <div className="christmas-snowfall" aria-hidden="true">
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="christmas-snowflake"
          style={{
            left: flake.left,
            animationDelay: flake.delay,
            animationDuration: flake.duration,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
          }}
        />
      ))}
    </div>
  );
}

export function ChristmasThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;
    let channel: RealtimeChannel | null = null;

    async function loadSettings() {
      const { data, error } = await supabase
        .from('site_settings')
        .select('christmas_enabled, christmas_start, christmas_end')
        .eq('id', 1)
        .maybeSingle();

      if (!mounted) return;

      if (error) {
        console.error('Erreur chargement thème Noël :', error.message);
        setActive(false);
        return;
      }

      setActive(isChristmasActive(data));
    }

    loadSettings();

    channel = supabase
      .channel('christmas-theme-settings')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'site_settings',
          filter: 'id=eq.1',
        },
        (payload) => {
          const settings = payload.new as ChristmasSettings;
          if (mounted) {
            setActive(isChristmasActive(settings));
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle(
      'christmas-mode',
      active
    );
  }, [active]);

  return (
    <>
      {active && <Snowfall />}
      {children}
    </>
  );
}
