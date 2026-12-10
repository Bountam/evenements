import React from 'react';
import { HolidaySnowCap } from './HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';

export type KpiFilterTone = 'neutral' | 'primary' | 'info' | 'warning' | 'danger' | 'success';

export interface KpiFilterItem {
  id: string;
  label: string;
  value: number | string;
  tone?: KpiFilterTone;
  active?: boolean;
  onClick?: () => void;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}

interface KpiFilterBarProps {
  items: KpiFilterItem[];
  ariaLabel: string;
  className?: string;
}

const IDLE_TONES: Record<KpiFilterTone, string> = {
  neutral: 'bg-app-card border-app-card-border text-app-text hover:border-app-primary-soft-border',
  primary: 'bg-app-primary-soft/60 border-app-primary-soft-border text-app-primary-ink hover:border-primary',
  info: 'bg-info-soft/70 border-info-border text-info hover:border-info',
  warning: 'bg-warning-soft/70 border-warning-border text-warning hover:border-warning',
  danger: 'bg-danger-soft/70 border-danger-border text-danger hover:border-danger',
  success: 'bg-success-soft/70 border-success-border text-success hover:border-success'
};

const ACTIVE_TONES: Record<KpiFilterTone, string> = {
  neutral: 'bg-primary text-secondary border-primary shadow-xs',
  primary: 'bg-primary text-secondary border-primary shadow-xs',
  info: 'bg-info-soft border-info text-info ring-2 ring-info/30 shadow-xs',
  warning: 'bg-warning-soft border-warning text-warning ring-2 ring-warning/30 shadow-xs',
  danger: 'bg-danger-soft border-danger text-danger ring-2 ring-danger/30 shadow-xs',
  success: 'bg-success-soft border-success text-success ring-2 ring-success/30 shadow-xs'
};

// Barre de KPIs cliquables servant de filtres directs (DESIGN.md §5).
export default function KpiFilterBar({ items, ariaLabel, className = '' }: KpiFilterBarProps) {
  const holidayEnabled = useHolidayMode();
  const colsClass =
    items.length <= 2
      ? 'grid-cols-2'
      : items.length === 3
        ? 'grid-cols-3 court:grid-cols-2'
        : 'grid-cols-2 sm:grid-cols-4 court:grid-cols-2';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`grid ${colsClass} gap-2 ${className}`}
    >
      {items.map((item) => {
        const tone = item.tone ?? 'neutral';
        const Icon = item.icon;
        const interactive = typeof item.onClick === 'function';
        const isSolidPrimaryActive = Boolean(item.active) && (tone === 'neutral' || tone === 'primary');

        return (
          <button
            key={item.id}
            type="button"
            disabled={!interactive}
            aria-pressed={interactive ? Boolean(item.active) : undefined}
            onClick={item.onClick}
            className={`relative min-h-11 px-3 py-2 rounded-xl border text-left transition-colors duration-150 flex items-center justify-between gap-2 ${
              interactive ? 'cursor-pointer' : 'cursor-default'
            } ${item.active ? ACTIVE_TONES[tone] : IDLE_TONES[tone]}`}
          >
            {holidayEnabled && <HolidaySnowCap variant="compact" />}
            <div className="min-w-0">
              <span
                className={`block text-micro font-medium leading-tight truncate ${
                  isSolidPrimaryActive ? 'text-secondary/85' : 'text-app-text-muted'
                }`}
              >
                {item.label}
              </span>
              <span className="block text-base sm:text-lg font-display font-bold tabular-nums leading-tight">
                {item.value}
              </span>
            </div>
            {Icon && (
              <Icon
                size={16}
                className={`shrink-0 ${isSolidPrimaryActive ? 'text-secondary' : 'opacity-80'}`}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
