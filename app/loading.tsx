
import { Sparkles, Aperture } from 'lucide-react';

export default function Loading() {
  return (
    <main className="page-container mmi-loading">
      <div className="mmi-loading-content">
        <div className="mmi-loading-logo">
          <Aperture size={32} />
        </div>

        <h2>
          MMI<span>Pocket</span>
        </h2>

        <p>Préparation de ta collection...</p>

        <div className="mmi-loading-track">
          <div className="mmi-loading-bar" />
        </div>

        <div className="mmi-loading-stars">
          <Sparkles size={14} />
          <span>Chargement en cours</span>
          <Sparkles size={14} />
        </div>
      </div>
    </main>
  );
}
