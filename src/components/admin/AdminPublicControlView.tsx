import React, { useEffect, useState } from 'react';
import { Maximize2, Megaphone, Monitor, MonitorUp, Moon, Pause, Play, Trash2, Sun, Target, Volume2, VolumeX } from 'lucide-react';
import type { EventSettings, PublicDisplayConfig, PublicDisplaySlideId } from '../../types';
import { networkManager } from '../../network';
import { resolvePublicMediaConfig } from '../../utils/publicMedia';
import {
  PUBLIC_SLIDE_ORDER,
  resolvePublicDisplayConfig
} from '../matrices/reparothon/PublicEngagementPanel';
import Button from '../shared/Button';
import Card from '../shared/Card';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { fieldInputClass } from '../shared/TextField';

interface AdminPublicControlViewProps {
  event: EventSettings;
  isMobileDevice?: boolean;
  canOpenProjectorWindow?: boolean;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  onOpenPublicWindow: () => void;
  onEnterFullscreen: () => void;
  children?: React.ReactNode;
}

export default function AdminPublicControlView({
  event,
  isMobileDevice = false,
  canOpenProjectorWindow = !isMobileDevice,
  isLightTheme,
  onToggleTheme,
  onOpenPublicWindow,
  onEnterFullscreen,
  children
}: AdminPublicControlViewProps) {
  const [flashText, setFlashText] = useState('');
  const [isWidePreview, setIsWidePreview] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsWidePreview(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const activeFlash = event.extraData?.publicFlash?.text ? String(event.extraData.publicFlash.text) : '';

  const sendFlash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flashText.trim()) return;
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicFlash: { text: flashText.trim(), timestamp: Date.now() }
      }
    });
    setFlashText('');
    showToast('Message flash envoyé sur l’Écran Public.', 'success');
  };

  const clearFlash = async () => {
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: { ...(event.extraData || {}), publicFlash: null }
    });
    showToast('Message flash retiré.', 'info');
  };

  const supportsEngagementControls =
    event.type === 'reparothon' || event.type === 'install_fest_linux';
  const supportsShowcaseVideoSound = event.type === 'kiosque_concours';
  const mediaConfig = resolvePublicMediaConfig(event);
  const isVideoMuted = Boolean(mediaConfig.videoMuted);
  const displayConfig = resolvePublicDisplayConfig(event);

  const toggleVideoAudio = async () => {
    const nextMuted = !isVideoMuted;
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicMediaConfig: { ...mediaConfig, videoMuted: nextMuted }
      }
    });
    showToast(
      nextMuted
        ? 'Son des vidéos coupé sur l’Écran Public.'
        : 'Son des vidéos activé sur l’Écran Public.',
      'info'
    );
  };

  const updateDisplayConfig = async (patch: Partial<PublicDisplayConfig>) => {
    const next: PublicDisplayConfig = { ...displayConfig, ...patch };
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicDisplayConfig: next
      }
    });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Barre de pilotage Écran Public */}
      <Card padding="sm" className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <form onSubmit={sendFlash} className="flex flex-1 min-w-[200px] items-center gap-2">
          <label htmlFor="admin-public-flash" className="sr-only">
            Message flash Écran Public
          </label>
          <input
            id="admin-public-flash"
            type="text"
            value={flashText}
            onChange={(e) => setFlashText(e.target.value)}
            placeholder="Message flash vers l'Écran Public…"
            className={`${fieldInputClass} flex-1 min-w-0`}
          />
          <Button type="submit" variant="primary" size="md" disabled={!flashText.trim()}>
            <Megaphone size={15} aria-hidden="true" />
            <span>Diffuser</span>
          </Button>
          {activeFlash && (
            <Button type="button" variant="danger" size="icon" onClick={() => void clearFlash()} aria-label="Effacer le message flash">
              <Trash2 size={15} aria-hidden="true" />
            </Button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {supportsShowcaseVideoSound && (
            <Button
              size="md"
              variant="secondary"
              data-testid="btn-admin-public-video-sound"
              aria-pressed={!isVideoMuted}
              onClick={() => void toggleVideoAudio()}
            >
              {isVideoMuted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
              <span>{isVideoMuted ? 'Son coupé' : 'Son activé'}</span>
            </Button>
          )}
          <Button size="md" variant="secondary" onClick={onToggleTheme}>
            {isLightTheme ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            <span>{isLightTheme ? 'Sombre' : 'Clair'}</span>
          </Button>
          <Button
            variant="primary"
            size="md"
            data-testid="btn-admin-public-fullscreen"
            onClick={onEnterFullscreen}
          >
            <Maximize2 size={15} aria-hidden="true" />
            <span>Plein écran</span>
          </Button>
          {canOpenProjectorWindow && (
            <Button variant="secondary" size="md" onClick={onOpenPublicWindow}>
              <MonitorUp size={15} aria-hidden="true" />
              <span>Projecteur</span>
            </Button>
          )}
        </div>

        {supportsEngagementControls && (
          <div className="w-full pt-2 border-t border-app-card-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={displayConfig.autoRotate && !displayConfig.pinnedSlide ? 'primary' : 'secondary'}
                onClick={() =>
                  void updateDisplayConfig({
                    pinnedSlide: null,
                    autoRotate: !displayConfig.autoRotate
                  })
                }
              >
                {displayConfig.autoRotate && !displayConfig.pinnedSlide ? (
                  <Pause size={13} aria-hidden="true" />
                ) : (
                  <Play size={13} aria-hidden="true" />
                )}
                <span>{displayConfig.autoRotate && !displayConfig.pinnedSlide ? 'Pause 12 s' : 'Auto 12 s'}</span>
              </Button>
              {PUBLIC_SLIDE_ORDER.map((slide) => {
                const isPinned = displayConfig.pinnedSlide === slide.id;
                return (
                  <Button
                    key={slide.id}
                    size="sm"
                    variant={isPinned ? 'primary' : 'subtle'}
                    data-testid={`btn-pin-slide-${slide.id}`}
                    onClick={() =>
                      void updateDisplayConfig({
                        pinnedSlide: isPinned ? null : (slide.id as PublicDisplaySlideId),
                        autoRotate: isPinned ? true : displayConfig.autoRotate
                      })
                    }
                  >
                    <span>{slide.label}</span>
                  </Button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-app-text-muted font-semibold tabular-nums">
                <Target size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Objectif :</span>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() =>
                    void updateDisplayConfig({
                      dailyTargetDevices: Math.max(5, displayConfig.dailyTargetDevices - 5)
                    })
                  }
                  aria-label="Réduire l'objectif du jour"
                >
                  -
                </Button>
                <strong className="text-app-text px-1">{displayConfig.dailyTargetDevices}</strong>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() =>
                    void updateDisplayConfig({
                      dailyTargetDevices: displayConfig.dailyTargetDevices + 5
                    })
                  }
                  aria-label="Augmenter l'objectif du jour"
                >
                  +
                </Button>
              </span>

              <Button
                size="sm"
                variant={displayConfig.showChallengeBar ? 'secondary' : 'subtle'}
                onClick={() =>
                  void updateDisplayConfig({
                    showChallengeBar: !displayConfig.showChallengeBar,
                    showHistoryBanner: !displayConfig.showChallengeBar
                  })
                }
              >
                <span>{displayConfig.showChallengeBar ? 'Masquer défi' : 'Afficher défi'}</span>
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Aperçu réduit en direct de l'Écran Public dans tous les formats (responsive < 1024 px, plein cadre >= 1024 px) */}
      <div
        data-testid="admin-public-preview-frame"
        className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl border border-app-card-border bg-app-surface-subtle/60 shadow-xs"
      >
        <div className="shrink-0 px-3 py-1.5 border-b border-app-card-border bg-app-card/85 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-app-text">
            <span className="w-2 h-2 rounded-full bg-success shrink-0" aria-hidden="true" />
            <Monitor size={13} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <span>Aperçu en direct de l'Écran Public</span>
          </span>
          {activeFlash && (
            <span className="text-micro font-semibold text-app-primary-ink truncate max-w-[55%]">
              Flash : {activeFlash}
            </span>
          )}
        </div>

        {isWidePreview ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 bg-app-bg">
            {children}
          </div>
        ) : (
          <ScrollZone className="flex-1 min-h-0 p-2 sm:p-3 bg-app-bg">
            {children}
          </ScrollZone>
        )}
      </div>
    </div>
  );
}
