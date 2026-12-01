import React from 'react';

// Couleurs de rang partagées par la console, le ruban et le classement
export const RANK_BADGE_CLASSES: Record<1 | 2 | 3, string> = {
  1: 'bg-warning-soft text-warning border border-warning-border',
  2: 'bg-app-surface-subtle text-app-text border border-app-card-border',
  3: 'bg-accent-soft text-accent border border-accent-border'
};

const OTHER_RANK = 'bg-app-primary-soft text-app-primary-ink border border-app-primary-soft-border';

interface RankBadgeProps {
  rank: number;
  className?: string;
}

export default function RankBadge({ rank, className = '' }: RankBadgeProps) {
  const colors = rank <= 3 ? RANK_BADGE_CLASSES[rank as 1 | 2 | 3] : OTHER_RANK;
  return (
    <span className={`tabular-nums font-bold px-1.5 py-0.5 rounded-md leading-none ${colors} ${className}`} aria-label={`Rang ${rank}`}>
      #{rank}
    </span>
  );
}
