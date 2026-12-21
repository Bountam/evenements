import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  Film,
  GraduationCap,
  HeartHandshake,
  Laptop,
  Leaf,
  Monitor,
  MonitorCheck,
  Pause,
  Play,
  Recycle,
  ShoppingBag,
  Users,
  VolumeX,
  Wrench
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type {
  PublicCapsuleContent,
  PublicCapsuleId,
  PublicMediaShowcaseConfig,
  PublicMediaSlotId,
  PublicShowcaseSlideId
} from '../../types';
import type { ContestPrizes } from '../../utils/prizes';
import {
  DEFAULT_PUBLIC_SLIDE_ORDER,
  getAllPublicMediaSources,
  normalizePublicSlideOrder,
  onPublicMediaChange,
  type ResolvedPublicMediaSource
} from '../../utils/publicMedia';
import { resolvePublicCapsules } from '../../data/insertechImpactFacts';
import {
  announcePublicShowcaseClosed,
  formatMediaTime,
  getLatestPublicShowcaseState,
  publishPublicShowcaseState,
  requestPublicShowcaseState,
  subscribePublicShowcaseRequests,
  subscribePublicShowcaseState,
  type PublicShowcaseState
} from '../../utils/publicShowcaseSync';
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
  eventId?: string;
  prizes: ContestPrizes;
  config: PublicMediaShowcaseConfig;
  holidayMode?: boolean;
  compact?: boolean;
  isPreview?: boolean;
}

function PublicEngagementShowcase({
  eventId,
  prizes,
  config,
  holidayMode = false,
  compact = false,
  isPreview = false
}: PublicEngagementShowcaseProps) {
  const shouldReduceMotion = useReducedMotion();
  const [mediaMap, setMediaMap] = useState<Record<PublicMediaSlotId, ResolvedPublicMediaSource | null>>({
    'video-1': null,
    'video-2': null
  });
  const [videoUrls, setVideoUrls] = useState<Record<PublicMediaSlotId, string | null>>({
    'video-1': null,
    'video-2': null
  });
  const [pinnedQuerySlide] = useState<PublicShowcaseSlideId | null>(() => readPinnedQuerySlide());
  const [slideIndex, setSlideIndex] = useState(0);
  const shouldMuteVideo = isPreview || Boolean(config.videoMuted);
  const [audioBlockedByBrowser, setAudioBlockedByBrowser] = useState(false);
  const audioBlockedByBrowserRef = useRef(false);
  const effectiveMuted = shouldMuteVideo || audioBlockedByBrowser;
  const [remoteState, setRemoteState] = useState<PublicShowcaseState | null>(() =>
    eventId ? getLatestPublicShowcaseState(eventId) : null
  );
  const masterIdRef = useRef<string>(`showcase-${Math.random().toString(36).slice(2, 10)}`);
  const masterRole = useMemo<'projector' | 'console' | 'mobile'>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('vue=public')) {
      return 'projector';
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && !document.fullscreenElement) {
      return 'mobile';
    }
    return 'console';
  }, []);
  const posterBySlotRef = useRef<Partial<Record<PublicMediaSlotId, { sig: string; dataUrl: string }>>>({});
  const posterScheduleRef = useRef<{ sig: string; handle: number; isIdle: boolean } | null>(null);
  const lastBroadcastedPosterKeyRef = useRef<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoProgressedRef = useRef(false);
  const lastMediaActivityRef = useRef(0);
  const lastObservedVideoTimeRef = useRef(0);
  const lastTimeAdvanceAtRef = useRef(0);
  const stallRecoveryAttemptsRef = useRef(0);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const tryPlayVideoRef = useRef<(el: HTMLVideoElement | null) => void>(() => {});
  const mediaUrlCacheRef = useRef<
    Record<PublicMediaSlotId, { signature: string; url: string; isObjectUrl: boolean } | null>
  >({
    'video-1': null,
    'video-2': null
  });

  // Charger les sources vidéo (streaming disque HTTP 206 du compagnon PC ou repli Blob IndexedDB)
  useEffect(() => {
    let active = true;
    const load = () => {
      void getAllPublicMediaSources().then((sources) => {
        if (active) setMediaMap(sources);
      });
    };
    load();
    const unsub = onPublicMediaChange(load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Résoudre l'URL de lecture : URL directe HTTP 206 (sans blob RAM) ou Object URL IndexedDB gérée proprement
  useEffect(() => {
    const slots: PublicMediaSlotId[] = ['video-1', 'video-2'];
    let changed = false;
    const nextUrls: Record<PublicMediaSlotId, string | null> = { 'video-1': null, 'video-2': null };

    for (const slot of slots) {
      const source = mediaMap[slot];
      const existing = mediaUrlCacheRef.current[slot];

      if (source?.streamUrl) {
        const sig = `stream:${source.meta.updatedAt}:${source.streamUrl}`;
        if (existing && existing.signature === sig) {
          nextUrls[slot] = existing.url;
        } else {
          if (existing?.isObjectUrl) URL.revokeObjectURL(existing.url);
          mediaUrlCacheRef.current[slot] = { signature: sig, url: source.streamUrl, isObjectUrl: false };
          nextUrls[slot] = source.streamUrl;
          changed = true;
        }
      } else if (source?.blob) {
        const sig = `blob:${source.meta.updatedAt}:${source.meta.size}:${source.meta.fileName}`;
        if (existing && existing.signature === sig) {
          nextUrls[slot] = existing.url;
        } else {
          if (existing?.isObjectUrl) URL.revokeObjectURL(existing.url);
          const url = URL.createObjectURL(source.blob);
          mediaUrlCacheRef.current[slot] = { signature: sig, url, isObjectUrl: true };
          nextUrls[slot] = url;
          changed = true;
        }
      } else {
        if (existing) {
          if (existing.isObjectUrl) URL.revokeObjectURL(existing.url);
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
          if (cache[slot]!.isObjectUrl) {
            URL.revokeObjectURL(cache[slot]!.url);
          }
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

  const hasFreshExternalMaster = Boolean(
    eventId &&
      remoteState &&
      remoteState.eventId === eventId &&
      remoteState.masterId !== masterIdRef.current &&
      Date.now() - (remoteState.receivedAt ?? remoteState.updatedAt) < 10_000
  );
  // 1 seule instance maître réelle : la fenêtre projecteur a toujours la priorité sur tout aperçu
  const isMaster =
    !isPreview && !(masterRole !== 'projector' && hasFreshExternalMaster && remoteState?.masterRole === 'projector');
  const isMirroringLiveMaster = !isMaster && hasFreshExternalMaster;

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
    if (isMirroringLiveMaster && remoteState?.activeSlideId) {
      return remoteState.activeSlideId;
    }
    return slides[slideIndex] || 'prizes';
  }, [pinnedQuerySlide, slides, slideIndex, videoUrls, isMirroringLiveMaster, remoteState?.activeSlideId]);

  const advanceSlide = useCallback(() => {
    if (pinnedQuerySlide || isMirroringLiveMaster || slides.length <= 1) return;
    setSlideIndex((prev) => (prev + 1) % slides.length);
  }, [pinnedQuerySlide, isMirroringLiveMaster, slides.length]);

  const activeVideoUrl =
    !isPreview && !isMirroringLiveMaster && (currentSlide === 'video-1' || currentSlide === 'video-2')
      ? videoUrls[currentSlide]
      : null;

  // Signaler au thème festif qu'une vraie vidéo est active (reporte la poursuite Grinch pendant la lecture)
  useEffect(() => {
    if (isPreview || isMirroringLiveMaster || typeof document === 'undefined') return;
    document.documentElement.dataset.publicVideoPlaying = activeVideoUrl ? 'true' : 'false';
    return () => {
      document.documentElement.dataset.publicVideoPlaying = 'false';
    };
  }, [activeVideoUrl, isPreview, isMirroringLiveMaster]);

  // Écouter l'état diffusé par l'instance maître (lorsqu'on est en mode aperçu ou mobile)
  useEffect(() => {
    if (!eventId || (isMaster && masterRole === 'projector')) return;
    setRemoteState(getLatestPublicShowcaseState(eventId));
    requestPublicShowcaseState(eventId);
    const unsub = subscribePublicShowcaseState((nextState, targetEventId) => {
      if (targetEventId !== eventId) return;
      if (!nextState) {
        setRemoteState(null);
      } else if (nextState.masterId !== masterIdRef.current) {
        setRemoteState(nextState);
      }
    });
    const stalenessCheck = window.setInterval(() => {
      setRemoteState((prev) =>
        prev && Date.now() - (prev.receivedAt ?? prev.updatedAt) >= 10_000 ? null : prev
      );
    }, 2000);
    return () => {
      unsub();
      window.clearInterval(stalenessCheck);
    };
  }, [eventId, isMaster, masterRole]);

  const publishMasterState = useCallback(
    (forceIncludePoster = false) => {
      if (!isMaster || !eventId) return;
      let videoPayload: PublicShowcaseState['video'];
      if (currentSlide === 'video-1' || currentSlide === 'video-2') {
        const slotId = currentSlide;
        const item = mediaMap[slotId]?.meta;
        const el = videoRef.current;
        const sigKey = `${eventId}:${slotId}:${item?.updatedAt ?? 0}:${item?.fileName ?? ''}`;
        const cachedPoster = posterBySlotRef.current[slotId]?.dataUrl;
        const shouldSendPoster = Boolean(
          cachedPoster && (forceIncludePoster || lastBroadcastedPosterKeyRef.current !== sigKey)
        );
        if (shouldSendPoster) {
          lastBroadcastedPosterKeyRef.current = sigKey;
        }
        videoPayload = {
          slotId,
          fileName: item?.fileName,
          currentTime: el && Number.isFinite(el.currentTime) ? el.currentTime : 0,
          duration: el && Number.isFinite(el.duration) ? el.duration : 0,
          isPlaying: Boolean(el && !el.paused && !el.ended),
          ...(shouldSendPoster ? { posterDataUrl: cachedPoster } : {})
        };
      }
      publishPublicShowcaseState({
        eventId,
        masterId: masterIdRef.current,
        masterRole,
        activeSlideId: currentSlide,
        slideIndex,
        slideCount: slides.length,
        updatedAt: Date.now(),
        ...(videoPayload ? { video: videoPayload } : {})
      });
    },
    [isMaster, eventId, masterRole, currentSlide, slideIndex, slides.length, mediaMap]
  );

  // Capture différée hors chemin critique de lecture vidéo (aucune lecture GPU→CPU synchrone)
  const schedulePosterCapture = useCallback(
    (el: HTMLVideoElement, slotId: PublicMediaSlotId) => {
      if (!isMaster || !eventId) return;
      const item = mediaMap[slotId]?.meta;
      const sig = `${item?.updatedAt ?? 0}:${item?.fileName ?? ''}`;
      if (posterBySlotRef.current[slotId]?.sig === sig) return;
      if (posterScheduleRef.current?.sig === sig) return;
      if (!el || el.readyState < 3 || el.videoWidth <= 0 || el.videoHeight <= 0 || el.currentTime < 0.4) {
        return;
      }

      const captureTask = () => {
        posterScheduleRef.current = null;
        if (videoRef.current !== el || el.readyState < 3 || el.videoWidth <= 0 || el.videoHeight <= 0) {
          return;
        }
        try {
          const maxW = 320;
          const scale = Math.min(1, maxW / el.videoWidth);
          const w = Math.max(1, Math.round(el.videoWidth * scale));
          const h = Math.max(1, Math.round(el.videoHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(el, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
          posterBySlotRef.current[slotId] = { sig, dataUrl };
          publishMasterState(false);
        } catch {
          // Capture non critique
        }
      };

      if (typeof window.requestIdleCallback === 'function') {
        const handle = window.requestIdleCallback(captureTask, { timeout: 2000 });
        posterScheduleRef.current = { sig, handle, isIdle: true };
      } else {
        const handle = window.setTimeout(captureTask, 1200);
        posterScheduleRef.current = { sig, handle, isIdle: false };
      }
    },
    [isMaster, eventId, mediaMap, publishMasterState]
  );

  // Diffuser l'état à un rythme modéré (2 s) afin de ne pas saturer le canal principal pendant la lecture 4K
  useEffect(() => {
    if (!isMaster || !eventId) return;
    publishMasterState(false);
    const heartbeat = window.setInterval(() => publishMasterState(false), 2000);
    const unsubRequests = subscribePublicShowcaseRequests((reqEventId) => {
      if (reqEventId === eventId) {
        publishMasterState(true);
      }
    });
    return () => {
      window.clearInterval(heartbeat);
      unsubRequests();
    };
  }, [isMaster, eventId, currentSlide, publishMasterState]);

  useEffect(() => {
    if (!isMaster || !eventId) return;
    const handleClose = () => announcePublicShowcaseClosed(eventId, masterIdRef.current);
    window.addEventListener('beforeunload', handleClose);
    return () => {
      window.removeEventListener('beforeunload', handleClose);
      announcePublicShowcaseClosed(eventId, masterIdRef.current);
    };
  }, [isMaster, eventId]);

  useEffect(() => {
    if (shouldMuteVideo) {
      audioBlockedByBrowserRef.current = false;
      setAudioBlockedByBrowser(false);
    }
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = shouldMuteVideo || audioBlockedByBrowserRef.current;
    el.muted = nextMuted;
    if (!nextMuted) {
      el.volume = 1;
    }
  }, [activeVideoUrl, currentSlide, shouldMuteVideo, audioBlockedByBrowser]);

  useEffect(() => {
    if (!audioBlockedByBrowser || shouldMuteVideo) return;
    const unlockAudio = () => {
      audioBlockedByBrowserRef.current = false;
      setAudioBlockedByBrowser(false);
      const el = videoRef.current;
      if (el) {
        el.muted = false;
        el.volume = 1;
        if (el.paused && !el.ended) {
          void el.play().catch(() => {});
        }
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [audioBlockedByBrowser, shouldMuteVideo]);

  const tryPlayVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el || el.ended) return;
      const targetMuted = shouldMuteVideo || audioBlockedByBrowserRef.current;
      el.muted = targetMuted;
      if (!targetMuted) {
        el.volume = 1;
      }
      if (!el.paused && el.readyState >= 2) return;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name;
          // AbortError fréquent pendant le chargement d'un gros MP4 4K : onCanPlay relancera la lecture
          if (name === 'AbortError') return;
          if (name === 'NotAllowedError' && !el.muted) {
            // Repli immédiat en muet si la fenêtre n'a pas encore reçu d'interaction utilisateur
            audioBlockedByBrowserRef.current = true;
            setAudioBlockedByBrowser(true);
            el.muted = true;
            const fallbackPromise = el.play();
            if (fallbackPromise && typeof fallbackPromise.catch === 'function') {
              fallbackPromise.catch(() => {});
            }
            return;
          }
          console.warn('Lecture vidéo différée :', err);
        });
      }
    },
    [shouldMuteVideo]
  );
  tryPlayVideoRef.current = tryPlayVideo;

  // Lancer la lecture lorsqu'une vraie vidéo devient active, et libérer explicitement le décodeur matériel en quittant
  useEffect(() => {
    videoProgressedRef.current = false;
    lastMediaActivityRef.current = Date.now();
    lastObservedVideoTimeRef.current = 0;
    lastTimeAdvanceAtRef.current = Date.now();
    stallRecoveryAttemptsRef.current = 0;
    pendingResumeTimeRef.current = null;
    const el = videoRef.current;
    if (!activeVideoUrl || !el) return;
    if (el.readyState >= 1 && el.currentTime > 0.5) {
      el.currentTime = 0;
    }
    tryPlayVideoRef.current(el);
    return () => {
      if (posterScheduleRef.current) {
        const scheduled = posterScheduleRef.current;
        if (scheduled.isIdle && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(scheduled.handle);
        } else {
          window.clearTimeout(scheduled.handle);
        }
        posterScheduleRef.current = null;
      }
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // Ignorer si l'élément vidéo est déjà démonté
      }
    };
  }, [activeVideoUrl, currentSlide]);

  // Rotation automatique des diapositives Prix et Capsules (aucun minuteur fixe pendant une vidéo)
  useEffect(() => {
    if (pinnedQuerySlide || isMirroringLiveMaster || slides.length <= 1 || activeVideoUrl) return;
    const timer = window.setTimeout(() => {
      advanceSlide();
    }, config.slideDurationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [
    currentSlide,
    activeVideoUrl,
    config.slideDurationSec,
    slides.length,
    pinnedQuerySlide,
    isMirroringLiveMaster,
    advanceSlide
  ]);

  // Moniteur de fluidité continu et patient : n'interrompt jamais un tamponnage normal
  useEffect(() => {
    if (!activeVideoUrl || isMirroringLiveMaster || isPreview) return;
    const STALL_RESUME_MS = 3000;
    const STALL_NUDGE_MS = 6000;
    const STALL_RELOAD_MS = 12000;
    const STALL_SKIP_MS = 18000;

    const healthTimer = window.setInterval(() => {
      const el = videoRef.current;
      if (!el || el.ended) return;
      if (document.hidden) {
        lastTimeAdvanceAtRef.current = Date.now();
        return;
      }
      if (Math.abs(el.currentTime - lastObservedVideoTimeRef.current) >= 0.05) {
        lastObservedVideoTimeRef.current = el.currentTime;
        lastTimeAdvanceAtRef.current = Date.now();
        stallRecoveryAttemptsRef.current = 0;
        return;
      }

      const stuckMs = Date.now() - lastTimeAdvanceAtRef.current;
      if (el.paused) {
        if (stuckMs >= STALL_RESUME_MS) {
          lastTimeAdvanceAtRef.current = Date.now();
          tryPlayVideoRef.current(el);
        }
        return;
      }

      if (el.readyState === 0) {
        if (stuckMs >= 20_000 && slides.length > 1 && !pinnedQuerySlide) {
          advanceSlide();
        }
        return;
      }

      const attempt = stallRecoveryAttemptsRef.current;

      // En cours de tamponnage (readyState < 3), ne jamais interrompre avec un micro-seek ou reload précoce
      if (el.readyState < 3) {
        if (attempt === 0 && stuckMs >= STALL_RELOAD_MS) {
          stallRecoveryAttemptsRef.current = 1;
          lastTimeAdvanceAtRef.current = Date.now();
          pendingResumeTimeRef.current = el.currentTime > 0.5 ? el.currentTime : null;
          try {
            el.load();
          } catch {
            // Ignorer
          }
          tryPlayVideoRef.current(el);
        } else if (attempt >= 1 && stuckMs >= STALL_SKIP_MS) {
          stallRecoveryAttemptsRef.current = 0;
          lastTimeAdvanceAtRef.current = Date.now();
          if (slides.length > 1 && !pinnedQuerySlide) {
            advanceSlide();
          } else {
            pendingResumeTimeRef.current = null;
            try {
              el.currentTime = 0;
              el.load();
            } catch {
              // Ignorer
            }
            tryPlayVideoRef.current(el);
          }
        }
        return;
      }

      if (stuckMs < STALL_NUDGE_MS) return;

      if (attempt === 0) {
        stallRecoveryAttemptsRef.current = 1;
        lastTimeAdvanceAtRef.current = Date.now();
        const dur = el.duration;
        const nextT =
          Number.isFinite(dur) && dur > 0.3
            ? Math.min(dur - 0.15, el.currentTime + 0.1)
            : el.currentTime + 0.1;
        try {
          el.currentTime = nextT;
        } catch {
          // Seek ignoré si non cherchable
        }
        tryPlayVideoRef.current(el);
      } else if (attempt === 1) {
        stallRecoveryAttemptsRef.current = 2;
        lastTimeAdvanceAtRef.current = Date.now();
        pendingResumeTimeRef.current = el.currentTime > 0.5 ? el.currentTime : null;
        try {
          el.load();
        } catch {
          // Ignorer
        }
        tryPlayVideoRef.current(el);
      } else {
        stallRecoveryAttemptsRef.current = 0;
        lastTimeAdvanceAtRef.current = Date.now();
        if (slides.length > 1 && !pinnedQuerySlide) {
          advanceSlide();
        } else {
          pendingResumeTimeRef.current = null;
          try {
            el.currentTime = 0;
            el.load();
          } catch {
            // Ignorer
          }
          tryPlayVideoRef.current(el);
        }
      }
    }, 1500);

    return () => window.clearInterval(healthTimer);
  }, [activeVideoUrl, isMirroringLiveMaster, isPreview, slides.length, pinnedQuerySlide, advanceSlide]);

  // Reprendre automatiquement si la fenêtre Écran Public redevient visible après réduction ou mise en veille
  useEffect(() => {
    if (!activeVideoUrl || isMirroringLiveMaster) return;
    const handleVisibility = () => {
      if (document.hidden) return;
      lastTimeAdvanceAtRef.current = Date.now();
      const el = videoRef.current;
      if (el && el.paused && !el.ended) {
        tryPlayVideoRef.current(el);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [activeVideoUrl, isMirroringLiveMaster]);

  const isVideoSlide = currentSlide === 'video-1' || currentSlide === 'video-2';

  const slideMotionProps = shouldReduceMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.18 } },
        exit: { opacity: 0, transition: { duration: 0.14 } }
      }
    : isVideoSlide
    ? {
        initial: { opacity: 0 },
        animate: {
          opacity: 1,
          transition: { duration: 0.28, ease: EASE_OUT_EXPO }
        },
        exit: {
          opacity: 0,
          transition: { duration: 0.2, ease: EASE_IN_OUT_SMOOTH }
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

  const renderVideoMirror = (slotId: PublicMediaSlotId) => {
    const synced = remoteState?.video?.slotId === slotId ? remoteState.video : undefined;
    const duration = synced?.duration && Number.isFinite(synced.duration) ? synced.duration : 0;
    const currentTime = synced?.currentTime && Number.isFinite(synced.currentTime) ? synced.currentTime : 0;
    const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
    const label = synced?.fileName || mediaMap[slotId]?.meta?.fileName || (slotId === 'video-1' ? 'Vidéo 1' : 'Vidéo 2');

    return (
      <div
        data-testid="public-video-mirror"
        className="relative public-video-surface rounded-2xl border-2 border-primary/45 shadow-md flex-1 min-h-0 h-full flex flex-col p-0 [--radius-outer:1rem] [--radius-pad:0.125rem]"
      >
        <div className="relative flex-1 min-h-0 h-full rounded-concentric overflow-hidden bg-app-surface-subtle flex items-center justify-center">
          {synced?.posterDataUrl ? (
            <img
              src={synced.posterDataUrl}
              alt={label}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-app-text-muted p-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-app-primary-soft border border-app-primary-soft-border flex items-center justify-center text-app-primary-ink">
                <Film size={24} aria-hidden="true" />
              </div>
            </div>
          )}

          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-app-card/90 border border-app-primary-soft-border text-app-primary-ink text-xs font-bold shadow-xs">
            <Monitor size={13} aria-hidden="true" />
            <span>
              {isMirroringLiveMaster
                ? "Lecture en cours sur l'Écran Public"
                : "Aperçu vidéo — lecture sur l'Écran Public"}
            </span>
          </div>

          <div className="absolute inset-x-0 bottom-0 bg-app-card/95 border-t border-app-card-border px-3 py-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-display font-bold text-app-text min-w-0 truncate">
                {synced?.isPlaying ? (
                  <Play size={12} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                ) : (
                  <Pause size={12} className="text-app-text-muted shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{label}</span>
              </span>
              <span className="font-mono font-bold text-app-text-muted tabular-nums shrink-0">
                {formatMediaTime(currentTime)} / {formatMediaTime(duration)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-app-surface-subtle overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderVideoSlide = (slotId: PublicMediaSlotId) => {
    if (isPreview || isMirroringLiveMaster) {
      return renderVideoMirror(slotId);
    }
    const url = videoUrls[slotId];
    if (!url) return null;

    const markVideoActive = () => {
      videoProgressedRef.current = true;
      lastMediaActivityRef.current = Date.now();
    };

    const markBufferingActivity = () => {
      lastMediaActivityRef.current = Date.now();
    };

    return (
      <div
        data-testid="public-video-frame"
        className="relative public-video-surface rounded-2xl border-2 border-primary/45 shadow-md flex-1 min-h-0 h-full flex flex-col p-0 [--radius-outer:1rem] [--radius-pad:0.125rem]"
      >
        <div className="flex-1 min-h-0 h-full rounded-concentric overflow-hidden bg-transparent flex items-center justify-center">
          <video
            ref={videoRef}
            key={url}
            src={url}
            preload={isPreview ? 'metadata' : 'auto'}
            muted={effectiveMuted}
            loop={slides.length <= 1 && !pinnedQuerySlide}
            playsInline
            disablePictureInPicture
            disableRemotePlayback
            onLoadStart={markBufferingActivity}
            onProgress={markBufferingActivity}
            onWaiting={markBufferingActivity}
            onStalled={markBufferingActivity}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (pendingResumeTimeRef.current !== null) {
                const target = pendingResumeTimeRef.current;
                pendingResumeTimeRef.current = null;
                const dur = el.duration;
                try {
                  el.currentTime =
                    Number.isFinite(dur) && dur > 1
                      ? Math.min(Math.max(0, target), dur - 0.5)
                      : Math.max(0, target);
                } catch {
                  // Ignorer si non cherchable
                }
              }
              markVideoActive();
              tryPlayVideoRef.current(el);
            }}
            onLoadedData={() => {
              markVideoActive();
            }}
            onCanPlay={(e) => {
              markVideoActive();
              if (e.currentTarget.paused) {
                tryPlayVideoRef.current(e.currentTarget);
              }
            }}
            onPlay={() => {
              markVideoActive();
              publishMasterState(false);
            }}
            onPause={() => publishMasterState(false)}
            onPlaying={markVideoActive}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              const t = el.currentTime;
              videoProgressedRef.current = true;
              lastMediaActivityRef.current = Date.now();
              if (Math.abs(t - lastObservedVideoTimeRef.current) >= 0.05) {
                lastObservedVideoTimeRef.current = t;
                lastTimeAdvanceAtRef.current = Date.now();
                stallRecoveryAttemptsRef.current = 0;
                schedulePosterCapture(el, slotId);
              }
            }}
            onEnded={advanceSlide}
            onError={(e) => {
              const mediaError = e.currentTarget.error;
              if (mediaError?.code === MediaError.MEDIA_ERR_ABORTED) return;
              console.warn('Erreur lecture vidéo Écran Public :', mediaError?.code, mediaError?.message);
              advanceSlide();
            }}
            className="w-full h-full object-contain rounded-concentric public-video-element"
            aria-label={slotId === 'video-1' ? 'Vidéo 1' : 'Vidéo 2'}
          />
        </div>
        {audioBlockedByBrowser && !shouldMuteVideo && !isPreview && (
          <div
            data-testid="public-video-audio-unlock-hint"
            className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-app-card/90 border border-app-card-border text-app-text text-xs font-semibold shadow-sm"
          >
            <VolumeX size={14} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <span>Touchez ou cliquez l’écran pour activer le son</span>
          </div>
        )}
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
                  className={`rounded-xl border flex flex-col justify-start items-center text-center showcase-capsule-metric min-h-0 min-w-0 ${
                    isAccent
                      ? 'bg-accent-soft/45 border-accent-border/75'
                      : 'bg-app-primary-soft/45 border-app-primary-soft-border/80'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className={`showcase-capsule-metric-illus rounded-2xl border bg-app-card flex items-center justify-center shrink-0 shadow-xs mx-auto ${
                      isAccent
                        ? 'border-accent-border text-accent'
                        : 'border-app-primary-soft-border text-app-primary-ink'
                    }`}
                  >
                    <MetricIcon className="w-[62%] h-[62%]" strokeWidth={2.1} />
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

export default React.memo(PublicEngagementShowcase);
