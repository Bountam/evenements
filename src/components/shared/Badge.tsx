import React from 'react';
import { withDefaultRadius } from './Button';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-app-surface-subtle border-app-card-border text-app-text-muted',
  primary: 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink',
  success: 'bg-success-soft border-success-border text-success',
  warning: 'bg-warning-soft border-warning-border text-warning',
  danger: 'bg-danger-soft border-danger-border text-danger',
  info: 'bg-info-soft border-info-border text-info',
  accent: 'bg-accent-soft border-accent-border text-accent'
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

/** Pastille d'état lisible dans les deux thèmes, en casse phrase sans majuscules forcées. */
export default function Badge({ tone = 'neutral', className = '', children, ...rest }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 ${withDefaultRadius('rounded-lg', className)} border text-xs font-semibold leading-tight shrink-0 ${TONES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
}
