import React from 'react';
import { Gift, Snowflake } from 'lucide-react';
import frostCornerLight from '../../assets/holiday-frost-corner-light.webp';
import frostCornerDark from '../../assets/holiday-frost-corner-dark.webp';

interface HolidayGarlandBarProps {
  variant?: 'compact' | 'public';
}

interface HolidaySnowLayerProps {
  density?: 'subtle' | 'festive';
}

interface HolidayFestiveCornerBadgeProps {
  variant?: 'gift' | 'snowflake';
  className?: string;
}

interface HolidaySnowCapProps {
  variant?: 'compact' | 'medium' | 'wide';
  borderWidth?: 1 | 2;
  className?: string;
}

const COMPACT_BULB_COLORS = [
  'var(--holiday-red)',
  'var(--holiday-gold)',
  'var(--color-primary)',
  'var(--holiday-ice)',
  'var(--holiday-pine)'
];

const COMPACT_BULB_COUNT = 18;
const PUBLIC_BULB_COUNT = 28;

/** Guirlande lumineuse sobre accrochée juste sous la bordure inférieure d'un en-tête. */
export function HolidayGarlandBar({ variant = 'compact' }: HolidayGarlandBarProps) {
  const isPublic = variant === 'public';
  const count = isPublic ? PUBLIC_BULB_COUNT : COMPACT_BULB_COUNT;

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-x-0 top-full pointer-events-none select-none overflow-hidden z-30 ${
        isPublic ? 'h-5' : 'h-3.5'
      }`}
    >
      <svg
        viewBox="0 0 1200 20"
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 w-full h-3"
      >
        <path
          d="M0,1 Q75,11 150,2 T300,2 T450,2 T600,2 T750,2 T900,2 T1050,2 T1200,1"
          fill="none"
          stroke="var(--holiday-wire)"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
      </svg>

      <div className="relative flex items-start justify-around px-2 sm:px-4 pt-0.5">
        {Array.from({ length: count }).map((_, idx) => {
          const color = COMPACT_BULB_COLORS[idx % COMPACT_BULB_COLORS.length];
          const isLower = idx % 2 === 1;
          return (
            <span
              key={idx}
              className="holiday-bulb flex flex-col items-center"
              style={{
                animationDelay: `${(idx % 5) * 0.45}s`,
                marginTop: isLower ? (isPublic ? '3px' : '2px') : '0px'
              }}
            >
              <span
                className="block w-1.5 h-0.5 rounded-t-xs"
                style={{ backgroundColor: 'var(--holiday-wire)', opacity: 0.7 }}
              />
              <span
                className={`block rounded-b-full rounded-t-xs shadow-xs ${
                  isPublic ? 'w-2 h-3' : 'w-1.5 h-2'
                }`}
                style={{ backgroundColor: color }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   GIVRE PHOTOGRAPHIQUE AUX 4 COINS (Fougères de glace réelles en arrière-plan)
   ============================================================================ */

const CORNER_POSITIONS: Array<{ posClass: string; transform?: string }> = [
  { posClass: 'top-0 left-0' },
  { posClass: 'top-0 right-0', transform: 'scaleX(-1)' },
  { posClass: 'bottom-0 left-0', transform: 'scaleY(-1)' },
  { posClass: 'bottom-0 right-0', transform: 'scale(-1, -1)' }
];

/** Cadre de givre cristallin photographique strictement en arrière-plan (z-0), sans empiéter sur le texte. */
export function HolidayFrostFrame({ density = 'subtle' }: HolidaySnowLayerProps) {
  const isFestive = density === 'festive';
  const sizeClass = isFestive
    ? 'absolute w-72 xl:w-96 2xl:w-[480px] h-auto opacity-100'
    : 'absolute w-44 sm:w-64 h-auto opacity-95';

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none select-none overflow-hidden z-0"
    >
      <div
        className={`absolute inset-0 ${
          isFestive ? 'holiday-frost-vignette-festive' : 'holiday-frost-vignette'
        }`}
      />

      {CORNER_POSITIONS.map((corner, idx) => (
        <React.Fragment key={idx}>
          <img
            src={frostCornerLight}
            alt=""
            className={`${sizeClass} ${corner.posClass} holiday-frost-light`}
            style={corner.transform ? { transform: corner.transform } : undefined}
          />
          <img
            src={frostCornerDark}
            alt=""
            className={`${sizeClass} ${corner.posClass} holiday-frost-dark`}
            style={corner.transform ? { transform: corner.transform } : undefined}
          />
        </React.Fragment>
      ))}
    </div>
  );
}

/* ============================================================================
   ACCUMULATION DE NEIGE NATURELLE SUR LES BORDS SUPÉRIEURS DES CARTES
   ============================================================================ */

const SNOW_CAP_CRESTS: Record<'compact' | 'medium' | 'wide', string> = {
  compact: 'M0,16 C28,16 42,6 82,7 C120,8 144,3 190,6 C236,9 262,4 308,8 C346,11 370,15 400,16',
  medium: 'M0,16 C26,16 48,4 94,6 C140,8 166,2 214,5 C262,8 294,4 342,7 C372,9 384,15 400,16',
  wide: 'M0,16 C24,16 50,3 98,5 C144,7 174,2 222,6 C268,9 302,3 348,6 C374,8 386,15 400,16'
};

/** Congère douce et asymétrique parfaitement posée sur le bord supérieur d'une carte. */
export function HolidaySnowCap({ variant = 'medium', borderWidth = 1, className = '' }: HolidaySnowCapProps) {
  const uid = React.useId().replace(/:/g, '');
  const gradId = `snow-cap-${uid}`;
  const crestPath = SNOW_CAP_CRESTS[variant];
  const fillPath = `${crestPath} L400,16 L0,16 Z`;
  const heightClass = variant === 'wide' ? 'h-3 sm:h-3.5' : 'h-2.5 sm:h-3';

  return (
    <div
      aria-hidden="true"
      className={`absolute left-3 right-3 !m-0 ${heightClass} pointer-events-none select-none z-10 ${className}`}
      style={{
        margin: 0,
        bottom: borderWidth === 2 ? 'calc(100% + 1px)' : '100%',
        filter: 'drop-shadow(0 1px 2px var(--holiday-snow-drop))'
      }}
    >
      <svg viewBox="0 0 400 16" preserveAspectRatio="none" className="w-full h-full block overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--holiday-snow-top)" />
            <stop offset="68%" stopColor="var(--holiday-snow-mid)" />
            <stop offset="100%" stopColor="var(--holiday-snow-shadow)" />
          </linearGradient>
        </defs>
        <path d={fillPath} fill={`url(#${gradId})`} />
        <path
          d={crestPath}
          fill="none"
          stroke="var(--holiday-snow-stroke)"
          strokeWidth="0.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/* ============================================================================
   FLOCONS ANIMÉS + ORNEMENTS
   ============================================================================ */

interface FlakeSpec {
  leftPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  driftPx: number;
}

const SUBTLE_FLAKES: FlakeSpec[] = [
  { leftPct: 3, size: 12, durationSec: 16, delaySec: -1, opacity: 0.38, driftPx: 12 },
  { leftPct: 7, size: 13, durationSec: 14, delaySec: -2, opacity: 0.44, driftPx: 14 },
  { leftPct: 12, size: 11, durationSec: 18, delaySec: -9, opacity: 0.36, driftPx: -10 },
  { leftPct: 18, size: 14, durationSec: 15, delaySec: -13, opacity: 0.48, driftPx: 15 },
  { leftPct: 23, size: 15, durationSec: 13, delaySec: -5, opacity: 0.50, driftPx: 12 },
  { leftPct: 29, size: 11, durationSec: 19, delaySec: -12, opacity: 0.34, driftPx: -14 },
  { leftPct: 35, size: 13, durationSec: 15, delaySec: -7, opacity: 0.42, driftPx: 11 },
  { leftPct: 41, size: 14, durationSec: 16, delaySec: -4, opacity: 0.46, driftPx: 10 },
  { leftPct: 47, size: 12, durationSec: 17, delaySec: -14, opacity: 0.38, driftPx: -13 },
  { leftPct: 52, size: 15, durationSec: 13, delaySec: -10, opacity: 0.52, driftPx: -12 },
  { leftPct: 58, size: 11, durationSec: 17, delaySec: -6, opacity: 0.38, driftPx: 16 },
  { leftPct: 64, size: 14, durationSec: 14, delaySec: -15, opacity: 0.46, driftPx: -11 },
  { leftPct: 69, size: 13, durationSec: 15, delaySec: -13, opacity: 0.44, driftPx: -10 },
  { leftPct: 76, size: 11, durationSec: 18, delaySec: -3, opacity: 0.36, driftPx: 12 },
  { leftPct: 82, size: 15, durationSec: 12, delaySec: -8, opacity: 0.50, driftPx: -15 },
  { leftPct: 88, size: 12, durationSec: 16, delaySec: -11, opacity: 0.40, driftPx: 10 },
  { leftPct: 93, size: 13, durationSec: 15, delaySec: -5, opacity: 0.44, driftPx: -12 },
  { leftPct: 97, size: 11, durationSec: 19, delaySec: -7, opacity: 0.35, driftPx: -8 }
];

const FESTIVE_FLAKES: FlakeSpec[] = [
  ...SUBTLE_FLAKES.map((f) => ({
    ...f,
    size: Math.round(f.size * 1.32),
    opacity: Math.min(0.72, Number((f.opacity * 1.35).toFixed(2))),
    durationSec: Math.max(9, f.durationSec - 2)
  })),
  { leftPct: 5, size: 18, durationSec: 11, delaySec: -6, opacity: 0.58, driftPx: 18 },
  { leftPct: 10, size: 15, durationSec: 14, delaySec: -1, opacity: 0.50, driftPx: -16 },
  { leftPct: 16, size: 21, durationSec: 10, delaySec: -8, opacity: 0.64, driftPx: 20 },
  { leftPct: 26, size: 19, durationSec: 12, delaySec: -13, opacity: 0.58, driftPx: -20 },
  { leftPct: 31, size: 16, durationSec: 13, delaySec: -3, opacity: 0.52, driftPx: -14 },
  { leftPct: 38, size: 20, durationSec: 12, delaySec: -10, opacity: 0.60, driftPx: 16 },
  { leftPct: 44, size: 15, durationSec: 15, delaySec: -5, opacity: 0.48, driftPx: -18 },
  { leftPct: 49, size: 14, durationSec: 17, delaySec: -14, opacity: 0.46, driftPx: 14 },
  { leftPct: 55, size: 24, durationSec: 9, delaySec: -2, opacity: 0.68, driftPx: 22 },
  { leftPct: 61, size: 17, durationSec: 13, delaySec: -9, opacity: 0.54, driftPx: -15 },
  { leftPct: 67, size: 20, durationSec: 11, delaySec: -6, opacity: 0.62, driftPx: 17 },
  { leftPct: 73, size: 19, durationSec: 11, delaySec: -4, opacity: 0.60, driftPx: 16 },
  { leftPct: 79, size: 15, durationSec: 15, delaySec: -11, opacity: 0.48, driftPx: -12 },
  { leftPct: 85, size: 22, durationSec: 10, delaySec: -7, opacity: 0.66, driftPx: 18 },
  { leftPct: 91, size: 16, durationSec: 14, delaySec: -12, opacity: 0.52, driftPx: -16 },
  { leftPct: 96, size: 18, durationSec: 12, delaySec: -3, opacity: 0.56, driftPx: 14 }
];

/** Couche légère de flocons SVG + givre cristallin tout autour de l'écran (zéro interaction souris). */
export function HolidaySnowLayer({ density = 'subtle' }: HolidaySnowLayerProps) {
  const flakes = density === 'festive' ? FESTIVE_FLAKES : SUBTLE_FLAKES;

  return (
    <>
      <HolidayFrostFrame density={density} />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none overflow-hidden z-0"
        style={{ contain: 'strict' }}
      >
        {flakes.map((flake, idx) => (
          <svg
            key={idx}
            width={flake.size}
            height={flake.size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--holiday-flake)"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="holiday-flake absolute top-0"
            style={
              {
                left: `${flake.leftPct}%`,
                opacity: flake.opacity,
                animationDuration: `${flake.durationSec}s`,
                animationDelay: `${flake.delaySec}s`,
                '--flake-drift': `${flake.driftPx}px`
              } as React.CSSProperties
            }
          >
            <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
          </svg>
        ))}
      </div>
    </>
  );
}

/** Petite touche hivernale en coin de carte (cadeau ou flocon vectoriel). */
export function HolidayFestiveCornerBadge({ variant = 'snowflake', className = '' }: HolidayFestiveCornerBadgeProps) {
  const Icon = variant === 'gift' ? Gift : Snowflake;
  return (
    <span
      aria-hidden="true"
      className={`holiday-sway inline-flex items-center justify-center w-6 h-6 rounded-lg border border-app-card-border bg-app-card/90 shadow-xs pointer-events-none ${className}`}
      style={{ color: variant === 'gift' ? 'var(--holiday-red)' : 'var(--holiday-ice)' }}
    >
      <Icon size={13} />
    </span>
  );
}
