import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  GraduationCap,
  HeartHandshake,
  Laptop,
  Leaf,
  MonitorCheck,
  Recycle,
  ShoppingBag,
  Users,
  Wrench
} from 'lucide-react';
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

type CapsuleIconComponent = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

const CAPSULE_ICONS: Record<PublicCapsuleId, CapsuleIconComponent> = {
  capsule_economie_sociale: HeartHandshake,
  capsule_economie_circulaire: Recycle,
  capsule_insertion: GraduationCap,
  capsule_techno_engage: Wrench
};

const CAPSULE_METRIC_ICONS: Record<PublicCapsuleId, [CapsuleIconComponent, CapsuleIconComponent, CapsuleIconComponent]> = {
  capsule_economie_sociale: [Laptop, Users, ShoppingBag],
  capsule_economie_circulaire: [Recycle, MonitorCheck, Laptop],
  capsule_insertion: [Award, Briefcase, Building2],
  capsule_techno_engage: [Wrench, Users, Leaf]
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
  const videoProgressedRef = useRef(false);
  const lastMediaActivityRef = useRef(0);
  const mediaUrlCacheRef = useRef<Record<PublicMediaSlotId, { signature: string; url: string } | null>>({
    'video-1': null,
    'video-2': null
  });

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

  // Créer et révoquer les Object URLs uniquement lorsque le fichier d'un slot change réellement
  useEffect(() => {
    const slots: PublicMediaSlotId[] = ['video-1', 'video-2'];
    let changed = false;
    const nextUrls: Record<PublicMediaSlotId, string | null> = { 'video-1': null, 'video-2': null };

    for (const slot of slots) {
      const item = mediaMap[slot];
      const existing = mediaUrlCacheRef.current[slot];
      const sig = item?.blob ? `${item.updatedAt}:${item.size}:${item.fileName}` : null;

      if (sig && item?.blob) {
        if (existing && existing.signature === sig) {
          nextUrls[slot] = existing.url;
        } else {
          if (existing) URL.revokeObjectURL(existing.url);
          const url = URL.createObjectURL(item.blob);
          mediaUrlCacheRef.current[slot] = { signature: sig, url };
          nextUrls[slot] = url;
          changed = true;
        }
      } else {
        if (existing) {
          URL.revokeObjectURL(existing.url);
          mediaUrlCacheRef.current[slot] = null;
          changed = true;
        }
        nextUrls[slot] = null;
      }
    }

    if (changed) {
      setVideoUrls(nextUrls);
    }
  }, [mediaMap]);

  useEffect(() => {
    const cache = mediaUrlCacheRef.current;
    return () => {
      (['video-1', 'video-2'] as PublicMediaSlotId[]).forEach((slot) => {
        if (cache[slot]) {
          URL.revokeObjectURL(cache[slot]!.url);
          cache[slot] = null;
        }
      });
    };
  }, []);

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

  const tryPlayVideo = useCallback((el: HTMLVideoElement | null) => {
    if (!el || el.ended) return;
    if (!el.paused && el.readyState >= 2) return;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err: unknown) => {
        const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name;
        // AbortError fréquent pendant le chargement d'un gros MP4 4K : onCanPlay relancera la lecture
        if (name === 'AbortError') return;
        console.warn('Lecture vidéo différée :', err);
      });
    }
  }, []);

  // Lancer la lecture explicite lorsqu'une vraie vidéo locale devient active
  useEffect(() => {
    setVideoStarted(false);
    videoProgressedRef.current = false;
    lastMediaActivityRef.current = Date.now();
    if (!activeVideoUrl || !videoRef.current) return;
    const el = videoRef.current;
    if (el.readyState >= 1 && el.currentTime > 0.5) {
      el.currentTime = 0;
    }
    tryPlayVideo(el);
  }, [activeVideoUrl, currentSlide, tryPlayVideo]);

  // Rotation automatique :
  // - Diapositives Prix et Capsules : durée configurable (8 s / 12 s / 16 s)
  // - Vidéo locale (incluant MP4 4K longs) : aucun minuteur fixe — attend 100 % l'événement natif `onEnded`.
  //   Un garde-fou ne déclenche qu'en cas de fichier muet/bloqué (readyState === 0 sans aucune activité pendant 45 s).
  useEffect(() => {
    if (pinnedQuerySlide || slides.length <= 1) return;
    if (activeVideoUrl) {
      if (videoStarted) return;
      const watchdog = window.setInterval(() => {
        const el = videoRef.current;
        if (!el || videoProgressedRef.current || el.readyState > 0) return;
        if (Date.now() - lastMediaActivityRef.current >= 45_000) {
          advanceSlide();
        }
      }, 5_000);
      return () => window.clearInterval(watchdog);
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

    const markVideoActive = () => {
      videoProgressedRef.current = true;
      lastMediaActivityRef.current = Date.now();
      setVideoStarted(true);
    };

    const markBufferingActivity = () => {
      lastMediaActivityRef.current = Date.now();
    };

    return (
      <div
        data-testid="public-video-frame"
        className="relative holiday-frosted-card rounded-2xl border-2 border-primary/45 bg-app-card shadow-md flex-1 min-h-0 h-full flex flex-col p-0 [--radius-outer:1rem] [--radius-pad:0.125rem]"
      >
        <div className="flex-1 min-h-0 h-full rounded-concentric overflow-hidden bg-transparent flex items-center justify-center">
          <video
            ref={videoRef}
            key={url}
            src={url}
            preload="auto"
            muted
            loop={slides.length <= 1 && !pinnedQuerySlide}
            playsInline
            onLoadStart={markBufferingActivity}
            onProgress={markBufferingActivity}
            onWaiting={markBufferingActivity}
            onStalled={markBufferingActivity}
            onLoadedMetadata={(e) => {
              markVideoActive();
              tryPlayVideo(e.currentTarget);
            }}
            onLoadedData={(e) => {
              markVideoActive();
              tryPlayVideo(e.currentTarget);
            }}
            onCanPlay={(e) => {
              markVideoActive();
              tryPlayVideo(e.currentTarget);
            }}
            onPlay={markVideoActive}
            onPlaying={markVideoActive}
            onTimeUpdate={markVideoActive}
            onEnded={advanceSlide}
            onError={(e) => {
              const mediaError = e.currentTarget.error;
              if (mediaError?.code === MediaError.MEDIA_ERR_ABORTED) return;
              console.warn('Erreur lecture vidéo Écran Public :', mediaError?.code, mediaError?.message);
              advanceSlide();
            }}
            className="w-full h-full object-contain rounded-concentric"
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
        } bg-gradient-to-br via-app-card to-app-card shadow-md flex-1 min-h-0 h-full flex flex-col [--radius-outer:1rem] [--radius-pad:0.125rem]`}
      >
        <div className="relative flex-1 min-h-0 h-full overflow-hidden rounded-concentric flex flex-col justify-between showcase-capsule-inner">
          {/* Reflet lumineux discret en arrière-plan */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div className="public-shimmer-bar absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-primary/10 to-transparent" />
          </div>

          {/* Zone 1 : Badge thématique uniforme */}
          <motion.div {...staggerProps(0.06, 6)} className="relative flex items-start justify-between gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border font-black font-display showcase-capsule-badge ${
                isAccent
                  ? 'bg-accent/15 text-accent border-accent/35'
                  : 'bg-app-primary-soft text-app-primary-ink border-app-primary-soft-border'
              }`}
            >
              <Icon className="w-[1.05em] h-[1.05em] shrink-0" aria-hidden="true" />
              <span>{capsule.badge}</span>
            </span>
            {holidayMode && !compact && (
              <HolidayFestiveCornerBadge variant={isAccent ? 'gift' : 'snowflake'} />
            )}
          </motion.div>

          {/* Zone 2 : Chiffre vedette + Titre équilibré + Texte descriptif */}
          <motion.div {...staggerProps(0.11, 10)} className="relative space-y-0.5 shrink-0">
            <div
              className={`font-display font-black tracking-tight showcase-capsule-highlight ${
                isAccent ? 'text-accent' : 'text-app-primary-ink'
              }`}
            >
              {capsule.highlight}
            </div>
            <h4 className="font-display font-black text-app-text text-balance showcase-capsule-title">
              {capsule.title}
            </h4>
            <p className="text-app-text-muted showcase-capsule-body">
              {capsule.body}
            </p>
          </motion.div>

          {/* Zone 3 : 3 repères chiffrés uniformes alignés en haut avec illustration dédiée */}
          <div className="relative flex-1 min-h-0 grid grid-cols-3 items-stretch showcase-capsule-metrics">
            {capsule.metrics.map((m, idx) => {
              const MetricIcon = CAPSULE_METRIC_ICONS[capsule.id]?.[idx] ?? Icon;
              return (
                <motion.div
                  key={`${capsule.id}-metric-${idx}`}
                  {...staggerProps(0.165 + idx * 0.06, 12)}
                  className={`rounded-xl border flex flex-col justify-start items-start showcase-capsule-metric min-h-0 min-w-0 ${
                    isAccent
                      ? 'bg-accent-soft/45 border-accent-border/75'
                      : 'bg-app-primary-soft/45 border-app-primary-soft-border/80'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className={`showcase-capsule-metric-illus rounded-xl border bg-app-card flex items-center justify-center shrink-0 shadow-xs ${
                      isAccent
                        ? 'border-accent-border text-accent'
                        : 'border-app-primary-soft-border text-app-primary-ink'
                    }`}
                  >
                    <MetricIcon className="w-[58%] h-[58%]" strokeWidth={2.2} />
                  </div>
                  <span
                    className={`font-display font-black tracking-tight tabular-nums showcase-capsule-metric-val ${
                      isAccent ? 'text-accent' : 'text-app-primary-ink'
                    }`}
                  >
                    {m.value}
                  </span>
                  <span className="text-app-text font-semibold showcase-capsule-metric-label text-balance">
                    {m.label}
                  </span>
                </motion.div>
              );
            })}
          </div>

          {/* Zone 4 : Pied de carte uniforme */}
          <motion.div
            {...staggerProps(0.32, 8)}
            className={`relative rounded-xl border font-semibold showcase-capsule-footer shrink-0 ${
              isAccent
                ? 'bg-accent-soft/85 border-accent-border text-accent'
                : 'bg-app-primary-soft/85 border-app-primary-soft-border text-app-primary-ink'
            }`}
          >
            {capsule.footer}
          </motion.div>
        </div>

        {holidayMode && !compact && <HolidaySnowCap variant="compact" borderWidth={2} />}
      </div>
    );
  };

  return (
    <div
      data-testid="public-engagement-showcase"
      data-active-slide={currentSlide}
      className={`relative flex flex-col showcase-stage overflow-x-clip overflow-y-visible ${
        compact ? 'flex-[1.2] min-h-[210px] lg:min-h-0' : 'flex-1 min-h-[300px] lg:min-h-0'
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
              className={`flex-1 min-h-0 h-full grid grid-cols-1 grid-rows-2 ${
                compact || !holidayMode ? 'gap-2.5' : 'gap-3.5'
              }`}
            >
              <motion.div {...staggerProps(0, 10)} className="h-full min-h-0 flex flex-col">
                <PrizeCard kind="best" prize={prizes.best} size="lg" holidayMode={holidayMode && !compact} />
              </motion.div>
              <motion.div {...staggerProps(0.09, 10)} className="h-full min-h-0 flex flex-col">
                <PrizeCard kind="raffle" prize={prizes.raffle} size="lg" holidayMode={holidayMode && !compact} />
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
