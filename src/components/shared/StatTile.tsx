import React from 'react';

export type StatTone = 'primary' | 'info' | 'warning' | 'accent';

const TONES: Record<StatTone, string> = {
  primary: 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink',
  info: 'bg-info-soft border-info-border text-info',
  warning: 'bg-warning-soft border-warning-border text-warning',
  accent: 'bg-accent-soft border-accent-border text-accent'
};

interface StatTileProps {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  tone?: StatTone;
  children: React.ReactNode;
}

export default function StatTile({ icon: Icon, label, tone = 'primary', children }: StatTileProps) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${TONES[tone]}`} aria-hidden="true">
        <Icon size={15} />
      </div>
      <div className="min-w-0 tabular-nums">
        <span className="text-xs font-medium text-app-text-muted block leading-tight">{label}</span>
        {children}
      </div>
    </div>
  );
}
