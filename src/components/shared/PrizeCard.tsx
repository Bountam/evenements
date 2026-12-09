import React from 'react';
import { ContestPrize, ContestPrizes } from '../../utils/prizes';
import { PrizeImage } from './PrizeEditorModal';
import { HolidayFestiveCornerBadge, HolidaySnowCap } from './HolidayDecorations';

type PrizeKind = keyof ContestPrizes;

// Identité visuelle de chaque prix, partagée par toutes les cartes et le ruban
export const PRIZE_STYLES: Record<
  PrizeKind,
  { badge: string; shortBadge: string; subtitle?: string; badgeClass: string; valueClass: string; gradient: string; border: string }
> = {
  best: {
    badge: '1er prix',
    shortBadge: '1er prix',
    subtitle: 'Meilleur chrono',
    badgeClass: 'bg-warning/15 text-warning border border-warning/40',
    valueClass: 'bg-warning/15 text-warning border border-warning/40',
    gradient: 'from-amber-500/10',
    border: 'border-warning/40'
  },
  raffle: {
    badge: 'Tirage au sort',
    shortBadge: 'Tirage',
    badgeClass: 'bg-accent/20 text-accent border border-accent/40',
    valueClass: 'bg-app-primary-soft text-app-primary-ink border border-primary/40',
    gradient: 'from-purple-500/10',
    border: 'border-primary/50'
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
      className={`holiday-frosted-card bg-gradient-to-br ${style.gradient} via-app-card to-app-card border-2 ${style.border} shadow-md relative group [--radius-outer:1rem] ${
        isLarge
          ? 'p-2 sm:p-2.5 2xl:p-3 [--radius-pad:0.5rem] sm:[--radius-pad:0.625rem] 2xl:[--radius-pad:0.75rem] rounded-2xl flex items-center gap-2.5 sm:gap-3 2xl:gap-4 h-full'
          : 'p-2.5 [--radius-pad:0.625rem] rounded-2xl flex flex-col justify-between'
      }`}
    >
      <div className={isLarge ? 'contents' : 'flex items-center gap-2 mb-1'}>
        <div
          className={`rounded-concentric bg-white border border-slate-200/90 flex items-center justify-center shrink-0 shadow-sm overflow-hidden ${
            isLarge ? 'w-24 h-24 xl:w-28 xl:h-28 2xl:w-52 2xl:h-52 p-1 2xl:p-1.5' : 'w-14 h-14 xl:w-16 xl:h-16 p-1'
          }`}
        >
          <PrizeImage
            src={prize.image}
            alt={prize.title}
            kind={kind}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
          />
        </div>
        <div className={`min-w-0 flex-1 ${isLarge ? '2xl:space-y-1.5' : ''}`}>
          <div className="flex items-center gap-1.5 2xl:gap-2 flex-wrap">
            <span className={`px-2 ${isLarge ? '2xl:px-3 2xl:py-1 text-xs 2xl:text-base' : 'text-kiosk-caption'} py-0.5 rounded-md ${style.badgeClass} font-black font-display leading-tight`}>
              {isLarge ? style.badge : style.shortBadge}
            </span>
            {isLarge && style.subtitle && (
              <span className="text-xs 2xl:text-base font-bold text-app-text-muted">{style.subtitle}</span>
            )}
            {prize.value && (
              <span className={`px-1.5 ${isLarge ? '2xl:px-2.5 2xl:py-1 text-xs 2xl:text-base' : 'text-kiosk-caption'} py-0.5 rounded ${style.valueClass} font-black font-mono leading-tight`}>
                {isLarge ? `Valeur ${prize.value}` : prize.value}
              </span>
            )}
          </div>
          <h4
            className={`${isLarge ? 'text-base xl:text-lg 2xl:text-3xl mt-0.5 2xl:mt-1.5' : 'text-kiosk-body mt-0.5'} font-black text-app-text font-display tracking-tight leading-tight text-balance`}
          >
            {title}
          </h4>
          {isLarge && <p className="text-xs xl:text-sm 2xl:text-xl text-app-text-muted mt-0.5 2xl:mt-2 leading-snug">{prize.description}</p>}
        </div>
      </div>
      {!isLarge && <p className="text-kiosk-caption text-app-text-muted leading-snug font-sans">{prize.description}</p>}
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
