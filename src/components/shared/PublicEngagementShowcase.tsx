import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GraduationCap, HeartHandshake, Recycle, Wrench } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type {
  PublicCapsuleContent,
  PublicCapsuleId,
  PublicMediaItem,
  PublicMediaShowcaseConfig,
  PublicMediaSlotId,
  PublicShowcaseSlideId
} from '../../types';
import type { ContestPrizes } from '../../utils/prizes';
import {
  DEFAULT_PUBLIC_SLIDE_ORDER,
  getAllPublicMediaItems,
  normalizePublicSlideOrder,
  onPublicMediaChange
} from '../../utils/publicMedia';
import { resolvePublicCapsules } from '../../data/insertechImpactFacts';
import { HolidayFestiveCornerBadge, HolidaySnowCap } from './HolidayDecorations';
import PrizeCard from './PrizeCard';

export type { PublicShowcaseSlideId };

const VALID_SLIDES: PublicShowcaseSlideId[] = DEFAULT_PUBLIC_SLIDE_ORDER;

const CAPSULE_ICONS: Record<PublicCapsuleId, React.ComponentType<{ size?: number; className?: string }>> = {
  capsule_economie_sociale: HeartHandshake,
  capsule_economie_circulaire: Recycle,
  capsule_insertion: GraduationCap,
  capsule_techno_engage: Wrench
};

// Courbes GPU standard de l'affichage public moderne : démarrage vif + décélération soyeuse
const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
const EASE_IN_OUT_SMOOTH = [0.4, 0, 0.2, 1] as const;

function readPinnedQuerySlide(): PublicShowcaseSlideId | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('publicSlide');
  if (param && (VALID_SLIDES as string[]).includes(param)) {
    return param as PublicShowcaseSlideId;
  }
  return null;
}

interface PublicEngagementShowcaseProps {
  prizes: ContestPrizes;
  config: PublicMediaShowcaseConfig;
  holidayMode?: boolean;
  compact?: boolean;
}

export default function PublicEngagementShowcase({
  prizes,
  config,
  holidayMode = false,
  compact = false
}: PublicEngagementShowcaseProps) {
  const shouldReduceMotion = useReducedMotion();
  const [mediaMap, setMediaMap] = useState<Record<PublicMediaSlotId, PublicMediaItem | null>>({
    'video-1': null,
    'video-2': null
  });
  const [videoUrls, setVideoUrls] = useState<Record<PublicMediaSlotId, string | null>>({
    'video-1': null,
    'video-2': null
  });
  const [pinnedQuerySlide] = useState<PublicShowcaseSlideId | null>(() => readPinnedQuerySlide());
  const [slideIndex, setSlideIndex] = useState(0);
  const [videoStarted, setVideoStarted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Charger les vidéos locales depuis IndexedDB et écouter les mises à jour de l'admin PC
  useEffect(() => {
    let active = true;
    const load = () => {
      void getAllPublicMediaItems().then((items) => {
        if (active) setMediaMap(items);
      });
    };
    load();
    const unsub = onPublicMediaChange(load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Créer et révoquer proprement les Object URLs des vidéos
  useEffect(() => {
    const url1 = mediaMap['video-1']?.blob ? URL.createObjectURL(mediaMap['video-1'].blob) : null;
    const url2 = mediaMap['video-2']?.blob ? URL.createObjectURL(mediaMap['video-2'].blob) : null;
    setVideoUrls({ 'video-1': url1, 'video-2': url2 });
    return () => {
      if (url1) URL.revokeObjectURL(url1);
      if (url2) URL.revokeObjectURL(url2);
    };
  }, [mediaMap]);

  const resolvedCapsules = useMemo(() => resolvePublicCapsules(config), [config]);
  const capsuleById = useMemo(() => {
    const map = {} as Record<PublicCapsuleId, PublicCapsuleContent>;
    for (const c of resolvedCapsules) {
      map[c.id] = c;
    }
    return map;
  }, [resolvedCapsules]);

  const slides = useMemo<PublicShowcaseSlideId[]>(() => {
    const ordered = normalizePublicSlideOrder(config.slideOrder);
    const activeList = ordered.filter((id) => {
      if (id === 'prizes') return config.showPrizes !== false;
      if (id === 'video-1' || id === 'video-2') return Boolean(videoUrls[id]);
      return Boolean(capsuleById[id]?.enabled);
    });
    return activeList.length > 0 ? activeList : ['prizes'];
  }, [config.slideOrder, config.showPrizes, capsuleById, videoUrls]);

  useEffect(() => {
    if (slideIndex >= slides.length) {
      setSlideIndex(0);
    }
  }, [slides.length, slideIndex]);

  const currentSlide: PublicShowcaseSlideId = useMemo(() => {
    if (pinnedQuerySlide) {
      if (pinnedQuerySlide === 'video-1' && !videoUrls['video-1']) return 'prizes';
      if (pinnedQuerySlide === 'video-2' && !videoUrls['video-2']) return 'prizes';
      return pinnedQuerySlide;
    }
    return slides[slideIndex] || 'prizes';
  }, [pinnedQuerySlide, slides, slideIndex, videoUrls]);

  const advanceSlide = useCallback(() => {
    if (pinnedQuerySlide || slides.length <= 1) return;
    setSlideIndex((prev) => (prev + 1) % slides.length);
  }, [pinnedQuerySlide, slides.length]);

  const activeVideoUrl =
    currentSlide === 'video-1' || currentSlide === 'video-2' ? videoUrls[currentSlide] : null;

  // Lancer la lecture explicite lorsqu'une vraie vidéo locale devient active
  useEffect(() => {
    setVideoStarted(false);
    if (!activeVideoUrl || !videoRef.current) return;
    const el = videoRef.current;
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        advanceSlide();
      });
    }
  }, [activeVideoUrl, currentSlide, advanceSlide]);

  // Rotation automatique :
  // - Diapositives Prix et Capsules : durée configurable (8 s / 12 s / 16 s)
  // - Vidéo locale en lecture : aucun minuteur fixe — attend 100 % l'événement natif `onEnded`
  useEffect(() => {
    if (pinnedQuerySlide || slides.length <= 1) return;
    if (activeVideoUrl) {
      if (videoStarted) return;
      const startGuard = window.setTimeout(() => {
        advanceSlide();
      }, 8_000);
      return () => window.clearTimeout(startGuard);
    }
    const timer = window.setTimeout(() => {
      advanceSlide();
    }, config.slideDurationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [currentSlide, activeVideoUrl, videoStarted, config.slideDurationSec, slides.length, pinnedQuerySlide, advanceSlide]);

  const isVideoSlide = currentSlide === 'video-1' || currentSlide === 'video-2';

  const slideMotionProps = shouldReduceMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.18 } },
        exit: { opacity: 0, transition: { duration: 0.14 } }
      }
    : isVideoSlide
    ? {
        initial: { opacity: 0, scale: 0.986 },
        animate: {
          opacity: 1,
          scale: 1,
          transition: {
            opacity: { duration: 0.42, ease: EASE_OUT_EXPO },
            scale: { duration: 0.52, ease: EASE_OUT_EXPO }
          }
        },
        exit: {
          opacity: 0,
          scale: 0.99,
          transition: { duration: 0.34, ease: EASE_IN_OUT_SMOOTH }
        }
      }
    : {
        initial: { opacity: 0, x: 28, scale: 0.984 },
        animate: {
          opacity: 1,
          x: 0,
          scale: 1,
          transition: {
            x: { duration: 0.52, ease: EASE_OUT_EXPO },
            scale: { duration: 0.52, ease: EASE_OUT_EXPO },
            opacity: { duration: 0.38, ease: EASE_OUT_EXPO }
          }
        },
        exit: {
          opacity: 0,
          x: -28,
          scale: 0.988,
          transition: {
            x: { duration: 0.36, ease: EASE_IN_OUT_SMOOTH },
            scale: { duration: 0.36, ease: EASE_IN_OUT_SMOOTH },
            opacity: { duration: 0.28, ease: EASE_IN_OUT_SMOOTH }
          }
        }
      };

  const staggerProps = (delaySec: number, yOffset = 10) =>
    shouldReduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: yOffset },
          animate: {
            opacity: 1,
            y: 0,
            transition: {
              duration: 0.44,
              delay: delaySec,
              ease: EASE_OUT_EXPO
            }
          }
        };

  const renderVideoSlide = (slotId: PublicMediaSlotId) => {
    const url = videoUrls[slotId];
    if (!url) return null;

    return (
      <div
        data-testid="public-video-frame"
        className="relative holiday-frosted-card rounded-2xl border-2 border-primary/45 bg-app-card shadow-md flex-1 min-h-0 flex flex-col p-1.5 2xl:p-2 [--radius-outer:1rem] [--radius-pad:0.375rem] 2xl:[--radius-pad:0.5rem]"
      >
        <div className="flex-1 min-h-0 rounded-concentric overflow-hidden bg-secondary flex items-center justify-center">
          <video
            ref={videoRef}
            key={url}
            src={url}
            autoPlay
            muted
            loop={false}
            playsInline
            onPlay={() => setVideoStarted(true)}
            onPlaying={() => setVideoStarted(true)}
            onTimeUpdate={() => setVideoStarted(true)}
            onEnded={advanceSlide}
            onError={advanceSlide}
            className="w-full h-full object-contain"
            aria-label={slotId === 'video-1' ? 'Vidéo 1' : 'Vidéo 2'}
          />
        </div>
        {holidayMode && !compact && <HolidaySnowCap variant="compact" borderWidth={2} />}
      </div>
    );
  };

  const renderCapsuleCard = (capsule: PublicCapsuleContent) => {
    const isAccent = capsule.tone === 'accent';
    const Icon = CAPSULE_ICONS[capsule.id];

    return (
      <div
        data-testid={`public-capsule-slide-${capsule.id}`}
        className={`relative holiday-frosted-card rounded-2xl border-2 ${
          isAccent ? 'border-accent/40 from-purple-500/10' : 'border-primary/45 from-primary/15'
        } bg-gradient-to-br via-app-card to-app-card shadow-md flex-1 min-h-0 flex flex-col justify-between ${
          compact ? 'p-2.5 gap-1.5' : 'p-2.5 2xl:p-5 gap-1.5 2xl:gap-3.5'
        }`}
      >
        {/* Reflet lumineux discret en arrière-plan */}
        <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden" aria-hidden="true">
          <div className="public-shimmer-bar absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-primary/10 to-transparent" />
        </div>

        {/* Zone 1 : Badge thématique uniforme */}
        <motion.div {...staggerProps(0.06, 6)} className="relative flex items-start justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 2xl:px-3 2xl:py-1 rounded-lg border text-micro 2xl:text-sm font-black font-display ${
              isAccent
                ? 'bg-accent/15 text-accent border-accent/35'
                : 'bg-app-primary-soft text-app-primary-ink border-app-primary-soft-border'
            }`}
          >
            <Icon size={compact ? 12 : 14} aria-hidden="true" />
            <span>{capsule.badge}</span>
          </span>
          {holidayMode && !compact && (
            <HolidayFestiveCornerBadge variant={isAccent ? 'gift' : 'snowflake'} />
          )}
        </motion.div>

        {/* Zone 2 : Chiffre vedette + Titre équilibré + Texte descriptif */}
        <motion.div {...staggerProps(0.11, 10)} className="relative space-y-0.5 2xl:space-y-1.5">
          <div
            className={`font-display font-black tracking-tight leading-none ${
              isAccent ? 'text-accent' : 'text-app-primary-ink'
            } ${compact ? 'text-2xl' : 'text-2xl 2xl:text-5xl'}`}
          >
            {capsule.highlight}
          </div>
          <h4
            className={`font-display font-black text-app-text leading-tight text-balance ${
              compact ? 'text-sm' : 'text-base 2xl:text-2xl'
            }`}
          >
            {capsule.title}
          </h4>
          {!compact && (
            <p className="text-xs 2xl:text-lg text-app-text-muted leading-snug">
              {capsule.body}
            </p>
          )}
        </motion.div>

        {/* Zone 3 : 3 repères chiffrés uniformes en vague douce gauche -> droite */}
        <div className={`relative grid grid-cols-3 ${compact ? 'gap-1.5' : 'gap-1.5 2xl:gap-3'}`}>
          {capsule.metrics.map((m, idx) => (
            <motion.div
              key={`${capsule.id}-metric-${idx}`}
              {...staggerProps(0.165 + idx * 0.06, 12)}
              className={`rounded-xl bg-app-surface-subtle/90 border border-app-card-border flex flex-col justify-center ${
                compact ? 'p-1.5' : 'p-1.5 2xl:p-3.5'
              }`}
            >
              <span
                className={`font-display font-black leading-tight text-app-text ${
                  compact ? 'text-sm' : 'text-base 2xl:text-3xl'
                }`}
              >
                {m.value}
              </span>
              <span
                className={`text-app-text-muted leading-tight mt-0.5 ${
                  compact ? 'text-micro' : 'text-micro 2xl:text-sm font-medium'
                }`}
              >
                {m.label}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Zone 4 : Pied de carte uniforme */}
        {!compact && (
          <motion.div
            {...staggerProps(0.32, 8)}
            className="relative px-2.5 py-1.5 2xl:px-3.5 2xl:py-2.5 rounded-xl bg-app-primary-soft/85 border border-app-primary-soft-border text-micro 2xl:text-base font-semibold text-app-primary-ink leading-snug"
          >
            {capsule.footer}
          </motion.div>
        )}

        {holidayMode && !compact && <HolidaySnowCap variant="compact" borderWidth={2} />}
      </div>
    );
  };

  return (
    <div
      data-testid="public-engagement-showcase"
      data-active-slide={currentSlide}
      className={`relative flex-1 flex flex-col overflow-x-clip overflow-y-visible ${
        compact ? 'min-h-[176px]' : 'min-h-[260px]'
      }`}
    >
      <AnimatePresence initial={false} mode="sync">
        <motion.div
          key={currentSlide}
          {...slideMotionProps}
          className={`absolute inset-0 flex flex-col ${holidayMode && !compact ? 'pt-3.5' : ''}`}
        >
          {currentSlide === 'prizes' && (
            <div
              className={`flex-1 min-h-0 ${
                compact ? 'grid grid-cols-2 gap-2.5' : `grid grid-cols-1 ${holidayMode ? 'gap-3.5' : 'gap-2.5'}`
              }`}
            >
              <motion.div {...staggerProps(0, 10)} className="h-full min-h-0 flex flex-col">
                <PrizeCard kind="best" prize={prizes.best} size={compact ? 'sm' : 'lg'} holidayMode={holidayMode && !compact} />
              </motion.div>
              <motion.div {...staggerProps(0.09, 10)} className="h-full min-h-0 flex flex-col">
                <PrizeCard kind="raffle" prize={prizes.raffle} size={compact ? 'sm' : 'lg'} holidayMode={holidayMode && !compact} />
              </motion.div>
            </div>
          )}

          {currentSlide === 'video-1' && renderVideoSlide('video-1')}
          {currentSlide === 'video-2' && renderVideoSlide('video-2')}
          {currentSlide !== 'prizes' &&
            currentSlide !== 'video-1' &&
            currentSlide !== 'video-2' &&
            capsuleById[currentSlide] &&
            renderCapsuleCard(capsuleById[currentSlide])}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
