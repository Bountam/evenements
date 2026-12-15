import React from 'react';
import { ContestPrize, ContestPrizes } from '../../utils/prizes';
import { PrizeImage } from './PrizeEditorModal';
import { HolidayFestiveCornerBadge, HolidaySnowCap } from './HolidayDecorations';

type PrizeKind = keyof ContestPrizes;

// Identité visuelle de chaque prix, partagée par toutes les cartes et le ruban
export const PRIZE_STYLES: Record<
  PrizeKind,
  {
    badge: string;
    shortBadge: string;
    subtitle?: string;
    callout?: string;
    badgeClass: string;
    valueClass: string;
    gradient: string;
    border: string;
  }
> = {
  best: {
    badge: 'Grand prix',
    shortBadge: 'Grand prix',
    subtitle: 'Meilleur chrono',
    badgeClass: 'bg-warning-soft text-warning border border-warning-border',
    valueClass: 'bg-warning-soft text-warning border border-warning-border',
    gradient: 'from-amber-500/15',
    border: 'border-warning/50'
  },
  raffle: {
    badge: 'Prix de participation',
    shortBadge: 'Participation',
    subtitle: 'Tirage parmi tous',
    callout: 'Peu importe votre temps, venez participer pour courir la chance de le gagner !',
    badgeClass: 'bg-primary text-secondary border border-primary',
    valueClass: 'bg-app-primary-soft text-app-primary-ink border border-primary/40',
    gradient: 'from-primary/15',
    border: 'border-primary/60'
  }
};

interface PrizeCardProps {
  kind: PrizeKind;
  prize: ContestPrize;
  size: 'sm' | 'lg';
  holidayMode?: boolean;
}

export default function PrizeCard({ kind, prize, size, holidayMode = false }: PrizeCardProps) {
  const style = PRIZE_STYLES[kind];
  const isLarge = size === 'lg';
  const title = isLarge ? prize.title : prize.shortTitle || prize.title;

  return (
    <div
      className={`holiday-frosted-card bg-gradient-to-br ${style.gradient} via-app-card to-app-card border-2 ${style.border} shadow-md relative group h-full min-h-0 flex flex-col rounded-2xl [--radius-outer:1rem] [--radius-pad:0.125rem]`}
    >
      <div
        className={`relative flex-1 min-h-0 h-full overflow-hidden rounded-concentric showcase-prize-inner ${
          isLarge ? 'flex items-center' : 'flex flex-col justify-center'
        }`}
      >
        <div className={isLarge ? 'contents' : 'flex items-center gap-2 min-w-0'}>
          <div
            className={`rounded-xl bg-white border border-slate-200/90 flex items-center justify-center shrink-0 shadow-sm overflow-hidden ${
              isLarge ? 'showcase-prize-img-lg' : 'showcase-prize-img-sm'
            }`}
          >
            <PrizeImage
              src={prize.image}
              alt={prize.title}
              kind={kind}
              className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
            />
          </div>
          <div className={`min-w-0 flex-1 min-h-0 ${isLarge ? 'flex flex-col justify-center' : ''}`}>
            <div className={`flex items-center gap-1.5 flex-wrap ${isLarge && holidayMode ? 'pr-7' : ''}`}>
              <span
                className={`${
                  isLarge ? 'showcase-prize-kicker rounded-lg' : 'showcase-prize-badge rounded-md'
                } ${style.badgeClass} font-black font-display leading-none`}
              >
                {isLarge ? style.badge : style.shortBadge}
              </span>
              {isLarge && style.subtitle && (
                <span className="showcase-prize-badge px-0 font-bold text-app-text-muted">{style.subtitle}</span>
              )}
              {prize.value && (
                <span className={`showcase-prize-badge rounded ${style.valueClass} font-black font-mono leading-tight`}>
                  {isLarge ? `Valeur ${prize.value}` : prize.value}
                </span>
              )}
            </div>
            <h4
              className={`${isLarge ? 'showcase-prize-title-lg mt-0.5' : 'showcase-prize-title-sm mt-0.5'} font-black text-app-text font-display tracking-tight text-balance`}
            >
              {title}
            </h4>
            {isLarge && (
              <p className="showcase-prize-desc-lg text-app-text-muted mt-0.5">{prize.description}</p>
            )}
            {isLarge && style.callout && (
              <p className="showcase-prize-callout mt-0.5 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink font-semibold">
                {style.callout}
              </p>
            )}
          </div>
        </div>
        {!isLarge && (
          <p className="showcase-prize-desc-sm text-app-text-muted font-sans">{prize.description}</p>
        )}
      </div>
      {holidayMode && isLarge && (
        <HolidayFestiveCornerBadge
          variant={kind === 'raffle' ? 'gift' : 'snowflake'}
          className="absolute top-2 right-2"
        />
      )}
      {holidayMode && isLarge && <HolidaySnowCap variant="compact" borderWidth={2} />}
    </div>
  );
}
