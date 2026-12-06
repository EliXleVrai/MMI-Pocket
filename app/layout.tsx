import type { Metadata } from 'next';
import './globals.css';
import './christmas/christmas-theme.css';
import './christmas/christmas-animations.css';
import './christmas/christmas-advent.css';
import './christmas/christmas-quests.css';

import { Sidebar } from '@/components/sidebar';
import { ChristmasThemeProvider } from '../components/christmas/christmas-theme-provider';

export const metadata: Metadata = {
  title: 'MMI Pocket — La collection de la promo',
  description: 'Collectionne les cartes de la promotion MMI 2026–2029.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body>
        <ChristmasThemeProvider>
          <div className="app-shell">
            <Sidebar />
            <main className="main-content">
              {children}
            </main>
          </div>
        </ChristmasThemeProvider>
      </body>
    </html>
  );
}
