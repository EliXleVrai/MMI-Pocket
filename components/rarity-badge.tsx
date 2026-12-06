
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

const rarityLabels: Record<Rarity, string> = {
  common: 'Commune',
  uncommon: 'Peu commune',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
  mythic: 'Mythique',
  divine: 'Divin',
  festive: 'Festif',
  spooky: 'Effrayant',
};

export function RarityBadge({
  rarity,
  showLabel = true,
}: {
  rarity: Rarity;
  showLabel?: boolean;
}) {
  const symbols: Record<Rarity, React.ReactNode> = {
    common: (
      <circle cx="12" cy="12" r="6" className="rarity-symbol-outline" />
    ),
    uncommon: (
      <circle cx="12" cy="12" r="6" className="rarity-symbol-fill" />
    ),
    rare: (
      <>
        <circle cx="8" cy="12" r="4" className="rarity-symbol-fill" />
        <circle cx="17" cy="12" r="4" className="rarity-symbol-fill" />
      </>
    ),
    epic: (
      <path d="M12 3 L21 12 L12 21 L3 12 Z" className="rarity-symbol-fill" />
    ),
    legendary: (
      <>
        <path d="M8 3 L15 10 L8 17 L1 10 Z" className="rarity-symbol-fill" />
        <path d="M17 7 L24 14 L17 21 L10 14 Z" className="rarity-symbol-fill" />
      </>
    ),
    mythic: (
      <path d="M12 2 L15 9 L22 12 L15 15 L12 22 L9 15 L2 12 L9 9 Z" className="rarity-symbol-fill" />
    ),
    divine: (
      <>
        <path d="M12 2 L15 9 L22 12 L15 15 L12 22 L9 15 L2 12 L9 9 Z" className="rarity-symbol-fill" />
        <circle cx="12" cy="12" r="2" fill="white" />
      </>
    ),
    festive: (
      <>
        <path d="M12 2 L14.5 9 L22 12 L14.5 15 L12 22 L9.5 15 L2 12 L9.5 9 Z" className="rarity-symbol-fill" />
        <circle cx="12" cy="12" r="2" fill="white" />
      </>
    ),
    spooky: (
      <>
        <path d="M12 2 C17 2 21 6 21 12 C21 17 17 22 12 22 C7 22 3 17 3 12 C3 6 7 2 12 2 Z" className="rarity-symbol-fill" />
        <circle cx="9" cy="10" r="1.5" fill="white" />
        <circle cx="15" cy="10" r="1.5" fill="white" />
        <path d="M8 16 L10 14 L12 16 L14 14 L16 16" fill="none" stroke="white" strokeWidth="1.5" />
      </>
    ),
  };

  return (
    <span className={`rarity-badge rarity-${rarity}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {symbols[rarity]}
      </svg>
      {showLabel && <span>{rarityLabels[rarity]}</span>}
    </span>
  );
}
