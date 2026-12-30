import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, KeyRound, QrCode, Share2, Wifi } from 'lucide-react';
import type { EventSettings } from '../../types';
import type { SyncIndicatorColor } from '../../network';
import { getEventTypeLabel } from '../../utils/eventLabels';
import { EVENT_STATUS_LABELS, EVENT_STATUS_TONES, resolveEventStatus } from '../../utils/eventStatus';
import PanneauHote from '../reseau/PanneauHote';
import PanneauTablette from '../reseau/PanneauTablette';
import TabletPinSettings from '../tablette/TabletPinSettings';
import { MobileInstallPanel } from '../shared/MobileInstallModal';
import Button from '../shared/Button';
import Card from '../shared/Card';
import Badge from '../shared/Badge';
import EmptyState from '../shared/EmptyState';

export type NetworkSubTab = 'lan' | 'apk' | 'pin';

export interface NetworkDevicesPanelProps {
  activeEvent?: EventSettings | null;
  allEvents: EventSettings[];
  onSaveEvent: (updated: EventSettings) => Promise<void>;
  onStartHost: (evt?: EventSettings | null) => void;
  onLeaveSession: () => void;
  onJoinedSession?: (code: string) => void;
  onCreateNewEvent?: () => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  proposedJoinCode?: string;
  mismatchedClientVersions?: string[];
  currentVersion: string;
  isTablet?: boolean;
  deferredPwaPrompt: any;
  onInstallPwa: () => void;
  isStandalonePwa: boolean;
  initialSubTab?: NetworkSubTab;
}

const SYNC_DOT_STYLES: Record<SyncIndicatorColor, string> = {
  blue: 'bg-info',
  yellow: 'bg-warning animate-pulse',
  red: 'bg-danger'
};

const SUB_TABS: { id: NetworkSubTab; label: string; icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }> }[] = [
  { id: 'lan', label: 'Session LAN', icon: Wifi },
  { id: 'apk', label: 'App Mobile', icon: QrCode },
  { id: 'pin', label: 'Code PIN', icon: KeyRound }
];

/** Pôle inline unifié « Réseau & Tablettes » (Session LAN, App Mobile QR/APK, Code PIN). */
export default function NetworkDevicesPanel({
  activeEvent,
  allEvents,
  onSaveEvent,
  onStartHost,
  onLeaveSession,
  onJoinedSession,
  onCreateNewEvent,
  netStatus,
  sessionCode,
  syncColor,
  proposedJoinCode = '',
  mismatchedClientVersions = [],
  currentVersion,
  isTablet = false,
  deferredPwaPrompt,
  onInstallPwa,
  isStandalonePwa,
  initialSubTab
}: NetworkDevicesPanelProps) {
  const [subTab, setSubTab] = useState<NetworkSubTab>(initialSubTab ?? 'lan');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const shareableEvents = useMemo(
    () => allEvents.filter((evt) => !evt.extraData?.volunteerRegistry),
    [allEvents]
  );

  const [selectedPinEventId, setSelectedPinEventId] = useState<string>(
    () => activeEvent?.id || shareableEvents[0]?.id || allEvents[0]?.id || ''
  );

  useEffect(() => {
    if (activeEvent) {
      setSelectedPinEventId(activeEvent.id);
    } else if (
      shareableEvents.length > 0 &&
      !shareableEvents.some((e) => e.id === selectedPinEventId)
    ) {
      setSelectedPinEventId(shareableEvents[0].id);
    }
  }, [activeEvent, shareableEvents, selectedPinEventId]);

  const pinEvent = useMemo(() => {
    if (activeEvent) return activeEvent;
    return (
      shareableEvents.find((e) => e.id === selectedPinEventId) ??
      shareableEvents[0] ??
      allEvents[0] ??
      null
    );
  }, [activeEvent, shareableEvents, selectedPinEventId, allEvents]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = SUB_TABS.findIndex((t) => t.id === subTab);
    if (idx === -1) return;
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % SUB_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + SUB_TABS.length) % SUB_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SUB_TABS.length - 1;
    else return;
    e.preventDefault();
    const target = SUB_TABS[next].id;
    setSubTab(target);
    document.getElementById(`net-subtab-${target}`)?.focus();
  };

  return (
    <div className="space-y-4">
      {/* Sous-onglets segmentés compacts */}
      <div
        role="tablist"
        aria-label="Sections Réseau et Tablettes"
        onKeyDown={handleTabKeyDown}
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border"
      >
        {SUB_TABS.map((tab) => {
          const isActive = subTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              id={`net-subtab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`net-subpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-10 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-balance transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                isActive
                  ? 'bg-primary text-secondary font-bold shadow-xs'
                  : 'text-app-text-muted hover:text-app-text'
              }`}
            >
              <Icon size={14} aria-hidden="true" className="shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SOUS-ONGLET 1 : SESSION LAN */}
      {subTab === 'lan' && (
        <div
          id="net-subpanel-lan"
          role="tabpanel"
          aria-labelledby="net-subtab-lan"
          className="space-y-4"
        >
          {/* Carte d'état vivant */}
          <Card variant="subtle" padding="sm" className="rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${SYNC_DOT_STYLES[syncColor]}`}
                  aria-hidden="true"
                />
                <span className="text-xs sm:text-sm font-semibold text-app-text break-words">
                  {netStatus}
                </span>
              </div>
              <Badge tone={sessionCode ? 'success' : 'neutral'}>
                {sessionCode ? `Session ${sessionCode}` : 'Local'}
              </Badge>
            </div>

            {mismatchedClientVersions.map((clientVer) => (
              <div
                key={clientVer}
                role="status"
                className="p-2.5 rounded-lg border bg-warning-soft border-warning-border text-warning text-xs font-semibold flex items-center gap-2"
              >
                <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
                <span>{`Tablette en ${clientVer}, PC en ${currentVersion}`}</span>
              </div>
            ))}
          </Card>

          {isTablet ? (
            <PanneauTablette
              sessionCode={sessionCode}
              netStatus={netStatus}
              codePropose={proposedJoinCode}
              onJoined={(code) => onJoinedSession?.(code)}
              onLeave={onLeaveSession}
            />
          ) : sessionCode ? (
            <PanneauHote
              sessionCode={sessionCode}
              evenementNom={activeEvent?.name ?? ''}
              onLeave={onLeaveSession}
              onOpenMobileInstall={() => setSubTab('apk')}
            />
          ) : activeEvent ? (
            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold font-display text-app-text break-words">
                  {activeEvent.name}
                </span>
                <Badge tone="primary">{getEventTypeLabel(activeEvent.type)}</Badge>
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={() => onStartHost(activeEvent)}
                className="w-full"
                title="Cet appareil devient le PC hôte : il synchronise les tablettes sur le même Wi-Fi local, sans internet."
              >
                <Share2 size={15} aria-hidden="true" />
                <span>Créer la session hôte</span>
              </Button>
            </Card>
          ) : shareableEvents.length > 0 ? (
            <Card padding="sm" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3
                  className="text-xs font-bold text-app-text-muted"
                  title="Choisissez l'événement à synchroniser : cet appareil deviendra le PC hôte sur le Wi-Fi local."
                >
                  Partager un événement sur le réseau local
                </h3>
                <Badge tone="neutral">{shareableEvents.length}</Badge>
              </div>
              <div className="space-y-1.5">
                {shareableEvents.slice(0, 6).map((evt, index) => {
                  const status = resolveEventStatus(evt);
                  return (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => onStartHost(evt)}
                      title="Démarrer une session hôte LAN pour partager cet événement avec les tablettes."
                      className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                        index === 0
                          ? 'bg-app-primary-soft border-app-primary-soft-border hover:border-primary'
                          : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Share2 size={14} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                        <span className="text-xs sm:text-sm font-semibold text-app-text break-words">
                          Partager « {evt.name} »
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        <Badge tone={EVENT_STATUS_TONES[status]}>{EVENT_STATUS_LABELS[status]}</Badge>
                        <Badge tone="neutral">{getEventTypeLabel(evt.type)}</Badge>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          ) : (
            <EmptyState
              icon={Wifi}
              title="Aucun événement à partager"
              description="Créez un événement pour démarrer une session hôte locale."
              actionLabel={onCreateNewEvent ? 'Créer un événement' : undefined}
              onAction={onCreateNewEvent}
            />
          )}
        </div>
      )}

      {/* SOUS-ONGLET 2 : APP MOBILE (monté uniquement quand actif pour le cycle de vie du serveur APK LAN) */}
      {subTab === 'apk' && (
        <div
          id="net-subpanel-apk"
          role="tabpanel"
          aria-labelledby="net-subtab-apk"
        >
          <MobileInstallPanel
            deferredPrompt={deferredPwaPrompt}
            onInstallPwa={onInstallPwa}
            isStandalone={isStandalonePwa}
          />
        </div>
      )}

      {/* SOUS-ONGLET 3 : CODE PIN */}
      {subTab === 'pin' && (
        <div
          id="net-subpanel-pin"
          role="tabpanel"
          aria-labelledby="net-subtab-pin"
          className="space-y-3"
        >
          {pinEvent ? (
            <>
              {!activeEvent && shareableEvents.length > 1 && (
                <div className="space-y-1">
                  <label htmlFor="pin-event-select" className="text-xs font-semibold text-app-text-muted block">
                    Événement ciblé
                  </label>
                  <select
                    id="pin-event-select"
                    value={pinEvent.id}
                    onChange={(e) => setSelectedPinEventId(e.target.value)}
                    className="w-full min-h-10 px-3 py-1.5 rounded-xl bg-app-input border border-app-input-border text-xs sm:text-sm text-app-text"
                  >
                    {shareableEvents.map((evt) => (
                      <option key={evt.id} value={evt.id}>
                        {evt.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <TabletPinSettings event={pinEvent} onSave={onSaveEvent} />
            </>
          ) : (
            <EmptyState
              icon={KeyRound}
              title="Aucun événement configuré"
              description="Créez un événement pour définir le code PIN des tablettes."
              actionLabel={onCreateNewEvent ? 'Créer un événement' : undefined}
              onAction={onCreateNewEvent}
            />
          )}
        </div>
      )}
    </div>
  );
}
