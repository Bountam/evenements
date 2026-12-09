import React from 'react';
import Button, { withDefaultRadius } from './Button';
import { HolidaySnowCap } from './HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';

interface EmptyStateProps {
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

/** État vide orienté action : présente la prochaine étape utile sans bruit visuel. */
export default function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  className = ''
}: EmptyStateProps) {
  const holidayEnabled = useHolidayMode();

  return (
    <div
      className={`relative surface-card ${withDefaultRadius('rounded-2xl', className)} p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <div
        className="w-11 h-11 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <Icon size={20} />
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-bold font-display text-app-text">{title}</h3>
        <p className="text-xs sm:text-sm text-app-text-muted leading-relaxed font-sans">{description}</p>
      </div>
      {actionLabel && onAction && (
        <Button variant="primary" size="md" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      )}
      {holidayEnabled && <HolidaySnowCap variant="medium" />}
    </div>
  );
}
