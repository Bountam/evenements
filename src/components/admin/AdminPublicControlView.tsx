import React, { useState } from 'react';
import { Megaphone, MonitorUp, Moon, Pause, Play, Trash2, Sun, Target } from 'lucide-react';
import type { EventSettings, PublicDisplayConfig, PublicDisplaySlideId } from '../../types';
import { networkManager } from '../../network';
import {
  PUBLIC_SLIDE_ORDER,
  resolvePublicDisplayConfig
} from '../matrices/reparothon/PublicEngagementPanel';
import Button from '../shared/Button';
import Card from '../shared/Card';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

interface AdminPublicControlViewProps {
  event: EventSettings;
  isMobileDevice: boolean;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  onOpenPublicWindow: () => void;
  children?: React.ReactNode;
}

export default function AdminPublicControlView({
  event,
  isMobileDevice,
  isLightTheme,
  onToggleTheme,
  onOpenPublicWindow,
  children
}: AdminPublicControlViewProps) {
  const [flashText, setFlashText] = useState('');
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
  const displayConfig = resolvePublicDisplayConfig(event);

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
        <form onSubmit={sendFlash} className="flex flex-1 min-w-[220px] items-center gap-2">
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

        <div className="flex items-center gap-2 shrink-0">
          <Button size="md" variant="secondary" onClick={onToggleTheme}>
            {isLightTheme ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            <span>{isLightTheme ? 'Sombre' : 'Clair'}</span>
          </Button>
          {!isMobileDevice && (
            <Button variant="primary" size="md" onClick={onOpenPublicWindow}>
              <MonitorUp size={15} aria-hidden="true" />
              <span>Ouvrir le projecteur</span>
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

      {/* Aperçu direct sur PC/Tablette ou télécommande épurée sur cellulaire */}
      {isMobileDevice ? (
        <ScrollZone className="flex-1 min-h-0">
          <Card padding="md" className="space-y-3">
            <span className={fieldLabelClass}>Télécommande Écran Public</span>
            <p className="text-xs text-app-text-muted">
              Diffusez des annonces en direct sur le téléviseur ou projecteur connecté au PC hôte.
            </p>
            {activeFlash ? (
              <div className="p-3 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink text-sm font-display font-bold">
                Affiché actuellement : {activeFlash}
              </div>
            ) : (
              <p className="text-xs text-app-text-muted">Aucun message flash affiché actuellement.</p>
            )}
          </Card>
        </ScrollZone>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl border border-app-card-border bg-app-card p-2">
          {children}
        </div>
      )}
    </div>
  );
}
