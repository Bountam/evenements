import React from 'react';
import Badge from './Badge';

interface SectionHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  count?: number;
  action?: React.ReactNode;
  className?: string;
}

/** En-tête de section uniforme : titre lisible, compteur optionnel et action alignée. */
export default function SectionHeader({
  title,
  subtitle,
  icon: Icon,
  count,
  action,
  className = ''
}: SectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon size={18} className="text-app-primary-ink shrink-0" aria-hidden="true" />}
          <h2 className="text-lg sm:text-xl font-bold font-display text-app-text truncate">{title}</h2>
          {typeof count === 'number' && (
            <Badge tone="neutral" className="tabular-nums">
              {count}
            </Badge>
          )}
        </div>
        {subtitle && <p className="text-xs sm:text-sm text-app-text-muted font-sans">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
}
