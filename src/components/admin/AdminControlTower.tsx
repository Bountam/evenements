import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Database,
  EllipsisVertical,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Play,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Trash2,
  Wifi
} from 'lucide-react';
import type { EventSettings, EventStatus } from '../../types';
import type { SyncIndicatorColor } from '../../network';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import type { EventLiveSummary, KpiTone } from '../../utils/adminMetrics';
import type { SqliteBackupStatus } from '../../utils/sqliteBackup';
import type { ImportCommitResult, ImportPreviewBundle } from '../../utils/universalImport';
import {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  EVENT_STATUS_TONES,
  resolveEventStatus
} from '../../utils/eventStatus';
import { getEventTypeLabel } from '../../utils/eventLabels';
import { MATRICES_LIST } from '../MatrixSelector';
import BrandLogo from '../shared/BrandLogo';
import { HolidayGarlandBar, HolidaySnowCap, HolidaySnowLayer } from '../shared/HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';
import Button from '../shared/Button';
import Card from '../shared/Card';
import Badge from '../shared/Badge';
import EmptyState from '../shared/EmptyState';
import ScrollZone from '../shared/ScrollZone';
import { confirmDialog } from '../shared/ConfirmDialog';
import { EventCreationPanel } from './EventCreationWizard';
import DataExchangeHub, { type DataHubSubTab } from './DataExchangeHub';
import NetworkDevicesPanel, { type NetworkSubTab } from './NetworkDevicesPanel';
import ResourcesHubPanel from './ResourcesHubPanel';
import SystemSettingsPanel from './SystemSettingsPanel';

export type TowerHubId = 'evenements' | 'donnees' | 'reseau' | 'ressources' | 'systeme';

export interface AdminControlTowerProps {
  events: EventSettings[];
  summaries: Record<string, EventLiveSummary>;
  activeHub: TowerHubId;
  onSelectHub: (hub: TowerHubId) => void;
  isCreateMode: boolean;
  onSetCreateMode: (creating: boolean) => void;
  onOpenEvent: (evt: EventSettings) => void;
  onCreateEvent: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  onSaveEvent: (updated: EventSettings) => Promise<void>;
  onChangeStatus: (evt: EventSettings, status: EventStatus) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onOpenImpactReport: (evt: EventSettings) => void;
  // Données & Impact inline
  dataSubTab: DataHubSubTab;
  dataScopeId?: string;
  importBundle: ImportPreviewBundle | null;
  onCancelImport: () => void;
  onImportCommitted: (result: ImportCommitResult) => void | Promise<void>;
  onTriggerFileImport: () => void;
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  // Réseau & Tablettes inline
  networkSubTab: NetworkSubTab;
  onOpenNetworkHub: () => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  proposedJoinCode?: string;
  onStartHost: (evt?: EventSettings | null) => void;
  onLeaveSession: () => void;
  onJoinedSession?: (code: string) => void;
  deferredPwaPrompt: any;
  onInstallPwa: () => void;
  isStandalonePwa: boolean;
  mismatchedClientVersions: string[];
  // Système inline
  isLightTheme: boolean;
  onToggleTheme: () => void;
  onCheckUpdates: () => void;
  isCheckingUpdate: boolean;
  availableRelease: ReleaseUpdateInfo | null;
  isUpdateDismissed: boolean;
  isUpdateBlocked: boolean;
  onPostponeUpdate: () => void;
  onIgnoreUpdate: () => void;
  onTriggerUpdate: () => void;
  isX40AutoUpdate?: boolean;
  isUpdatingX40?: boolean;
  onOpenPublicWindow?: () => void;
  currentVersion: string;
  isMobileDevice?: boolean;
  onExitAdminMode?: () => void;
}

const SYNC_STYLES: Record<SyncIndicatorColor, string> = {
  blue: '!bg-info-soft !border-info-border text-info',
  yellow: '!bg-warning-soft !border-warning-border text-warning',
  red: '!bg-danger-soft !border-danger-border text-danger'
};

const KPI_TONE_CLASSES: Record<KpiTone, string> = {
  neutral: 'bg-app-surface-subtle border-app-card-border text-app-text',
  primary: 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink',
  success: 'bg-success-soft border-success-border text-success',
  warning: 'bg-warning-soft border-warning-border text-warning',
  danger: 'bg-danger-soft border-danger-border text-danger',
  info: 'bg-info-soft border-info-border text-info'
};

const TOWER_HUBS: ReadonlyArray<{
  id: TowerHubId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
}> = [
  { id: 'evenements', label: 'Événements', shortLabel: 'Événements', icon: LayoutGrid },
  { id: 'donnees', label: 'Données & Impact', shortLabel: 'Données', icon: Database },
  { id: 'reseau', label: 'Réseau & Tablettes', shortLabel: 'Réseau', icon: Wifi },
  { id: 'ressources', label: 'Ressources', shortLabel: 'Ressources', icon: BookOpen },
  { id: 'systeme', label: 'Système', shortLabel: 'Système', icon: Settings }
];

const DESKTOP_RAIL_QUERY = '(min-width: 768px) and (min-height: 481px)';

function CardActionMenu({
  event,
  status,
  onChangeStatus,
  onOpenImpactReport,
  onDeleteEvent
}: {
  event: EventSettings;
  status: EventStatus;
  onChangeStatus: (evt: EventSettings, next: EventStatus) => Promise<void>;
  onOpenImpactReport: (evt: EventSettings) => void;
  onDeleteEvent: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleDelete = async () => {
    setOpen(false);
    const ok = await confirmDialog({
      title: `Supprimer « ${event.name} » ?`,
      message: 'Cette suppression efface définitivement les fiches associées sur cet appareil.',
      confirmLabel: 'Supprimer',
      tone: 'destructive'
    });
    if (ok) await onDeleteEvent(event.id);
  };

  return (
    <div ref={menuRef} className="relative shrink-0">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Actions pour ${event.name}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <EllipsisVertical size={16} aria-hidden="true" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-40 w-56 p-1.5 rounded-2xl [--radius-outer:1rem] [--radius-pad:0.375rem] bg-app-card border border-app-card-border shadow-xl flex flex-col gap-1">
          {status !== 'en_cours' && (
            <Button
              size="sm"
              variant="ghost"
              className="w-full !justify-start rounded-concentric"
              onClick={() => {
                setOpen(false);
                void onChangeStatus(event, 'en_cours');
              }}
            >
              <Play size={14} className="text-success" aria-hidden="true" />
              <span>{status === 'a_venir' ? 'Démarrer maintenant' : 'Rouvrir en cours'}</span>
            </Button>
          )}
          {status !== 'a_venir' && status !== 'archive' && (
            <Button
              size="sm"
              variant="ghost"
              className="w-full !justify-start rounded-concentric"
              onClick={() => {
                setOpen(false);
                void onChangeStatus(event, 'a_venir');
              }}
            >
              <RotateCcw size={14} className="text-info" aria-hidden="true" />
              <span>Passer à venir</span>
            </Button>
          )}
          {status !== 'termine' && (
            <Button
              size="sm"
              variant="ghost"
              className="w-full !justify-start rounded-concentric"
              onClick={() => {
                setOpen(false);
                void onChangeStatus(event, 'termine');
              }}
            >
              <CheckCircle2 size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Marquer terminé</span>
            </Button>
          )}
          {status !== 'archive' && (
            <Button
              size="sm"
              variant="ghost"
              className="w-full !justify-start rounded-concentric"
              onClick={() => {
                setOpen(false);
                void onChangeStatus(event, 'archive');
              }}
            >
              <Archive size={14} className="text-app-text-muted" aria-hidden="true" />
              <span>Archiver</span>
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="w-full !justify-start rounded-concentric"
            onClick={() => {
              setOpen(false);
              onOpenImpactReport(event);
            }}
          >
            <BarChart3 size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>Rapport d'Impact</span>
          </Button>
          <div className="my-0.5 border-t border-app-card-border" />
          <Button
            size="sm"
            variant="ghost"
            className="w-full !justify-start rounded-concentric text-danger hover:bg-danger-soft"
            onClick={() => void handleDelete()}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Supprimer</span>
          </Button>
        </div>
      )}
    </div>
  );
}

export default function AdminControlTower({
  events,
  summaries,
  activeHub,
  onSelectHub,
  isCreateMode,
  onSetCreateMode,
  onOpenEvent,
  onCreateEvent,
  onSaveEvent,
  onChangeStatus,
  onDeleteEvent,
  onOpenImpactReport,
  dataSubTab,
  dataScopeId,
  importBundle,
  onCancelImport,
  onImportCommitted,
  onTriggerFileImport,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  networkSubTab,
  onOpenNetworkHub,
  netStatus,
  sessionCode,
  syncColor,
  proposedJoinCode = '',
  onStartHost,
  onLeaveSession,
  onJoinedSession,
  deferredPwaPrompt,
  onInstallPwa,
  isStandalonePwa,
  mismatchedClientVersions,
  isLightTheme,
  onToggleTheme,
  onCheckUpdates,
  isCheckingUpdate,
  availableRelease,
  isUpdateDismissed,
  isUpdateBlocked,
  onPostponeUpdate,
  onIgnoreUpdate,
  onTriggerUpdate,
  isX40AutoUpdate = false,
  isUpdatingX40 = false,
  onOpenPublicWindow,
  currentVersion,
  isMobileDevice = false,
  onExitAdminMode
}: AdminControlTowerProps) {
  const [showDesktopRail, setShowDesktopRail] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(DESKTOP_RAIL_QUERY).matches : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(DESKTOP_RAIL_QUERY);
    const sync = () => setShowDesktopRail(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const countsByStatus = useMemo(() => {
    const counts: Record<EventStatus, number> = {
      en_cours: 0,
      a_venir: 0,
      termine: 0,
      archive: 0
    };
    for (const evt of events) {
      counts[resolveEventStatus(evt)] += 1;
    }
    return counts;
  }, [events]);

  const [statusFilter, setStatusFilter] = useState<EventStatus>('en_cours');
  const didAutoPickRef = useRef(false);

  useEffect(() => {
    if (didAutoPickRef.current || events.length === 0) return;
    didAutoPickRef.current = true;
    if (countsByStatus.en_cours === 0) {
      const firstNonEmpty = EVENT_STATUSES.find((s) => countsByStatus[s] > 0);
      if (firstNonEmpty) setStatusFilter(firstNonEmpty);
    }
  }, [events.length, countsByStatus]);

  const filteredEvents = useMemo(
    () => events.filter((evt) => resolveEventStatus(evt) === statusFilter),
    [events, statusFilter]
  );

  const totalLiveAlerts = useMemo(
    () =>
      events.reduce((sum, evt) => {
        if (resolveEventStatus(evt) !== 'en_cours') return sum;
        return sum + (summaries[evt.id]?.alerts.length ?? 0);
      }, 0),
    [events, summaries]
  );

  const holidayEnabled = useHolidayMode();
  const hasVisibleUpdate = Boolean(availableRelease && !isUpdateDismissed);

  const handleOpenCreateInline = () => {
    onSelectHub('evenements');
    onSetCreateMode(true);
  };

  const handleNavClick = (hub: TowerHubId) => {
    if (hub !== 'evenements' || isCreateMode) {
      onSetCreateMode(false);
    }
    onSelectHub(hub);
  };

  const renderRailBadge = (hubId: TowerHubId, active: boolean) => {
    const activeChip = 'bg-secondary/15 text-secondary border border-secondary/20';

    if (hubId === 'evenements') {
      if (totalLiveAlerts > 0) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums shrink-0 ${
              active ? activeChip : 'bg-danger-soft border border-danger-border text-danger'
            }`}
          >
            {totalLiveAlerts}
          </span>
        );
      }
      if (events.length > 0) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums shrink-0 ${
              active ? activeChip : 'bg-app-surface-subtle text-app-text-muted'
            }`}
          >
            {events.length}
          </span>
        );
      }
      return null;
    }

    if (hubId === 'donnees') {
      if (importBundle) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink'
            }`}
          >
            Import
          </span>
        );
      }
      if (sqliteStatus === 'error') {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-warning-soft border border-warning-border text-warning'
            }`}
          >
            SQLite
          </span>
        );
      }
      return null;
    }

    if (hubId === 'reseau') {
      if (mismatchedClientVersions.length > 0) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-warning-soft border border-warning-border text-warning'
            }`}
            title={`Tablette en ${mismatchedClientVersions[0]} (PC ${currentVersion})`}
          >
            Maj
          </span>
        );
      }
      return (
        <span
          className={`px-1.5 py-0.5 rounded-md text-micro font-semibold shrink-0 tabular-nums ${
            active
              ? activeChip
              : sessionCode
                ? 'bg-success-soft border border-success-border text-success'
                : 'bg-app-surface-subtle text-app-text-muted'
          }`}
        >
          {sessionCode ? `Session ${sessionCode}` : 'Local'}
        </span>
      );
    }

    if (hubId === 'systeme' && hasVisibleUpdate && availableRelease) {
      return (
        <span
          className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums shrink-0 ${
            active ? activeChip : 'bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink'
          }`}
        >
          v{availableRelease.version}
        </span>
      );
    }

    return null;
  };

  const hasMobileIndicator = (hubId: TowerHubId): boolean => {
    if (hubId === 'evenements') return totalLiveAlerts > 0;
    if (hubId === 'donnees') return Boolean(importBundle) || sqliteStatus === 'error';
    if (hubId === 'reseau') return Boolean(sessionCode) || mismatchedClientVersions.length > 0;
    if (hubId === 'systeme') return hasVisibleUpdate;
    return false;
  };

  return (
    <div className="h-dvh bg-app-bg text-app-text flex flex-col overflow-hidden safe-pt relative">
      {holidayEnabled && <HolidaySnowLayer density="subtle" />}

      {/* En-tête compact (≤ 3 emplacements, zéro sous-titre, zéro MoreMenu) */}
      <header className="relative shrink-0 z-30 bg-app-header border-b border-app-card-border backdrop-blur-xs">
        {holidayEnabled && <HolidayGarlandBar variant="compact" />}
        <div className="h-14 min-h-14 court:h-11 court:min-h-11 px-2.5 sm:px-5 flex items-center justify-between gap-2 max-w-7xl mx-auto">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="shrink-0">
              <BrandLogo size="md" alt="Insertech Événements" />
            </div>
            <h1 className="text-sm sm:text-base font-bold font-display text-app-text leading-tight flex items-center gap-1.5 min-w-0">
              <span className="max-sm:hidden">Tour de contrôle</span>
              {totalLiveAlerts > 0 && (
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-danger-soft border border-danger-border text-danger text-micro font-bold tabular-nums shrink-0"
                  title={`${totalLiveAlerts} alerte(s) sur les événements en cours`}
                >
                  {totalLiveAlerts}
                </span>
              )}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              size="icon-sm"
              onClick={onOpenNetworkHub}
              aria-label={`Synchronisation réseau : ${netStatus}`}
              title={sessionCode ? `Session active : ${sessionCode}` : netStatus}
              className={SYNC_STYLES[syncColor]}
            >
              <Wifi size={16} aria-hidden="true" />
            </Button>

            <Button
              variant="primary"
              size="sm"
              data-primary-action
              aria-label="Nouvel événement"
              onClick={handleOpenCreateInline}
              className="min-h-9 sm:min-h-10 px-2.5 sm:px-4 shrink-0"
            >
              <Plus size={15} aria-hidden="true" />
              <span className="sm:hidden">Nouveau</span>
              <span className="hidden sm:inline">Nouvel événement</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Corps persistant : rail gauche (desktop) + contenu actif */}
      <div className="relative z-10 flex-1 min-h-0 flex max-w-7xl w-full mx-auto overflow-hidden">
        {showDesktopRail && (
          <aside className="w-56 lg:w-60 shrink-0 border-r border-app-card-border bg-app-surface-subtle/50 flex flex-col justify-between p-3 gap-3">
            <nav aria-label="Navigation administrateur" className="space-y-1.5">
              {TOWER_HUBS.map((hub) => {
                const Icon = hub.icon;
                const active = activeHub === hub.id;
                return (
                  <button
                    key={hub.id}
                    type="button"
                    data-testid={`tower-nav-${hub.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleNavClick(hub.id)}
                    className={`w-full min-h-11 px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors duration-150 ${
                      active
                        ? 'bg-primary text-secondary border-primary font-bold shadow-xs'
                        : 'bg-app-card text-app-text border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      <Icon
                        size={16}
                        className={active ? 'text-secondary shrink-0' : 'text-app-primary-ink shrink-0'}
                        aria-hidden="true"
                      />
                      <span className="text-xs sm:text-sm font-display leading-snug text-balance break-words">
                        {hub.label}
                      </span>
                    </span>
                    {renderRailBadge(hub.id, active)}
                  </button>
                );
              })}
            </nav>

            <div className="pt-2 border-t border-app-card-border space-y-2">
              {isMobileDevice && onExitAdminMode && (
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={onExitAdminMode}
                  className="w-full !justify-start"
                >
                  <LogOut size={14} className="text-app-text-muted" aria-hidden="true" />
                  <span>Quitter Admin</span>
                </Button>
              )}
              <div className="px-2 text-micro font-medium text-app-text-muted tabular-nums">
                v{currentVersion}
              </div>
            </div>
          </aside>
        )}

        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
            holidayEnabled ? 'holiday-glass-surface' : ''
          }`}
        >
          {/* PÔLE 1 : ÉVÉNEMENTS (Liste par statut OU Création inline) */}
          {activeHub === 'evenements' && (
            <>
              {!isCreateMode && (
                <div className="shrink-0 border-b border-app-card-border/50 px-2 sm:px-5 pt-4 sm:pt-5 pb-2 court:pt-2 court:pb-1.5">
                  <div
                    role="tablist"
                    aria-label="Filtrer les événements par état"
                    className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 sm:gap-2"
                  >
                    {EVENT_STATUSES.map((status) => {
                      const active = statusFilter === status;
                      const count = countsByStatus[status];
                      return (
                        <button
                          key={status}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setStatusFilter(status)}
                          className={`relative inline-flex items-center justify-center gap-1 min-h-9 px-1.5 sm:px-3 py-1 rounded-xl border text-micro sm:text-xs font-semibold cursor-pointer transition-colors duration-150 min-w-0 ${
                            active
                              ? 'bg-primary text-secondary border-primary font-bold shadow-xs'
                              : 'bg-app-card text-app-text-muted border-app-card-border hover:text-app-text'
                          }`}
                        >
                          {holidayEnabled && <HolidaySnowCap variant="compact" />}
                          <span className="truncate">{EVENT_STATUS_LABELS[status]}</span>
                          <span
                            className={`px-1 py-0.5 rounded-md text-micro tabular-nums font-bold shrink-0 ${
                              active ? 'bg-secondary/15 text-secondary' : 'bg-app-surface-subtle text-app-text-muted'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <ScrollZone className="flex-1 min-h-0 px-3 sm:px-5 py-3 court:py-2">
                {isCreateMode ? (
                  <div className="max-w-3xl mx-auto pb-2">
                    <EventCreationPanel
                      onCancel={() => onSetCreateMode(false)}
                      onCreateEvent={(settings) => {
                        onSetCreateMode(false);
                        onCreateEvent(settings);
                      }}
                      onOpenImportHub={() => {
                        onSetCreateMode(false);
                        onSelectHub('donnees');
                      }}
                    />
                  </div>
                ) : filteredEvents.length === 0 ? (
                  <EmptyState
                    icon={events.length === 0 ? ShieldCheck : Layers}
                    title={
                      events.length === 0
                        ? 'Aucun événement pour le moment'
                        : `Aucun événement « ${EVENT_STATUS_LABELS[statusFilter]} »`
                    }
                    description={
                      events.length === 0
                        ? 'Créez votre première activité en 3 étapes.'
                        : 'Créez une activité ou changez de filtre.'
                    }
                    actionLabel="Créer un événement"
                    onAction={handleOpenCreateInline}
                    className="mt-2"
                  />
                ) : (
                  <div className="@container pb-2">
                    <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-3">
                      {filteredEvents.map((evt) => {
                        const summary = summaries[evt.id];
                        const status = resolveEventStatus(evt);
                        const matrix = MATRICES_LIST.find((m) => m.type === evt.type) || MATRICES_LIST[0];
                        const MatrixIcon = matrix.icon;
                        const alertsCount = summary?.alerts.length ?? 0;
                        const kpis = summary?.kpis ?? [
                          { id: '1', label: 'Fiches', value: 0, tone: 'neutral' as const },
                          { id: '2', label: 'Actifs', value: 0, tone: 'primary' as const },
                          { id: '3', label: 'Terminés', value: 0, tone: 'success' as const }
                        ];
                        const ctaLabel =
                          status === 'en_cours' ? 'Piloter' : status === 'a_venir' ? 'Préparer' : 'Consulter';

                        return (
                          <Card
                            key={evt.id}
                            as="article"
                            padding="sm"
                            variant={alertsCount > 0 ? 'highlight' : 'default'}
                            className="flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <div className="w-10 h-10 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                                    <MatrixIcon size={18} aria-hidden="true" />
                                  </div>
                                  <div className="min-w-0">
                                    <h2 className="font-display font-bold text-base text-app-text leading-tight break-words">
                                      {evt.name}
                                    </h2>
                                    <p className="text-micro text-app-text-muted">
                                      {getEventTypeLabel(evt.type)}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {alertsCount > 0 && (
                                    <Badge tone="danger" title={summary?.alerts[0]?.label}>
                                      <AlertTriangle size={12} aria-hidden="true" />
                                      <span className="tabular-nums">{alertsCount}</span>
                                    </Badge>
                                  )}
                                  <Badge tone={EVENT_STATUS_TONES[status]}>{EVENT_STATUS_LABELS[status]}</Badge>
                                  <CardActionMenu
                                    event={evt}
                                    status={status}
                                    onChangeStatus={onChangeStatus}
                                    onOpenImpactReport={onOpenImpactReport}
                                    onDeleteEvent={onDeleteEvent}
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar size={12} className="text-app-primary-ink" aria-hidden="true" />
                                  {evt.date}
                                </span>
                                {evt.location && (
                                  <span className="inline-flex items-center gap-1 break-words">
                                    <MapPin size={12} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                                    {evt.location}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-3 gap-1.5 pt-1">
                                {kpis.slice(0, 3).map((kpi) => (
                                  <div
                                    key={kpi.id}
                                    className={`px-2 py-1.5 rounded-xl border text-center ${KPI_TONE_CLASSES[kpi.tone]}`}
                                  >
                                    <div className="font-display font-bold text-base sm:text-lg leading-tight tabular-nums">
                                      {kpi.value}
                                    </div>
                                    <div className="text-micro font-medium opacity-90 break-words">
                                      {kpi.label}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-2 border-t border-app-card-border">
                              <Button
                                variant={status === 'en_cours' ? 'primary' : 'secondary'}
                                size="md"
                                onClick={() => onOpenEvent(evt)}
                                className="flex-1"
                              >
                                <span>{ctaLabel}</span>
                                <ArrowRight size={15} aria-hidden="true" />
                              </Button>

                              {status === 'a_venir' && (
                                <Button
                                  variant="primary"
                                  size="md"
                                  onClick={() => void onChangeStatus(evt, 'en_cours')}
                                  title="Passer l'événement en cours"
                                >
                                  <Play size={14} aria-hidden="true" />
                                  <span>Démarrer</span>
                                </Button>
                              )}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}
              </ScrollZone>
            </>
          )}

          {/* PÔLE 2 : DONNÉES & IMPACT (INLINE) */}
          {activeHub === 'donnees' && (
            <ScrollZone className="flex-1 min-h-0 px-3 sm:px-5 py-3 sm:py-4 court:py-2">
              <div className="max-w-4xl mx-auto pb-2">
                <DataExchangeHub
                  activeEvent={null}
                  allEvents={events}
                  initialSubTab={dataSubTab}
                  initialScopeId={dataScopeId}
                  importBundle={importBundle}
                  onCancelImport={onCancelImport}
                  onImportCommitted={onImportCommitted}
                  onTriggerFileImport={onTriggerFileImport}
                  onCreateEventFromRestarters={onCreateEvent}
                  sqliteStatus={sqliteStatus}
                  sqliteSavedAt={sqliteSavedAt}
                />
              </div>
            </ScrollZone>
          )}

          {/* PÔLE 3 : RÉSEAU & TABLETTES (INLINE) */}
          {activeHub === 'reseau' && (
            <ScrollZone className="flex-1 min-h-0 px-3 sm:px-5 py-3 sm:py-4 court:py-2">
              <div className="max-w-3xl mx-auto pb-2">
                <NetworkDevicesPanel
                  activeEvent={null}
                  allEvents={events}
                  onSaveEvent={onSaveEvent}
                  onStartHost={onStartHost}
                  onLeaveSession={onLeaveSession}
                  onJoinedSession={onJoinedSession}
                  onCreateNewEvent={handleOpenCreateInline}
                  netStatus={netStatus}
                  sessionCode={sessionCode}
                  syncColor={syncColor}
                  proposedJoinCode={proposedJoinCode}
                  mismatchedClientVersions={mismatchedClientVersions}
                  currentVersion={currentVersion}
                  isTablet={isMobileDevice}
                  deferredPwaPrompt={deferredPwaPrompt}
                  onInstallPwa={onInstallPwa}
                  isStandalonePwa={isStandalonePwa}
                  initialSubTab={networkSubTab}
                />
              </div>
            </ScrollZone>
          )}

          {/* PÔLE 4 : RESSOURCES (INLINE) */}
          {activeHub === 'ressources' && (
            <ScrollZone className="flex-1 min-h-0 px-3 sm:px-5 py-3 sm:py-4 court:py-2">
              <div className="max-w-4xl mx-auto pb-2">
                <ResourcesHubPanel />
              </div>
            </ScrollZone>
          )}

          {/* PÔLE 5 : SYSTÈME (INLINE) */}
          {activeHub === 'systeme' && (
            <ScrollZone className="flex-1 min-h-0 px-3 sm:px-5 py-3 sm:py-4 court:py-2">
              <div className="max-w-3xl mx-auto pb-2 space-y-4">
                <SystemSettingsPanel
                  event={null}
                  isLightTheme={isLightTheme}
                  onToggleTheme={onToggleTheme}
                  currentVersion={currentVersion}
                  availableRelease={hasVisibleUpdate ? availableRelease : null}
                  isCheckingUpdate={isCheckingUpdate}
                  onCheckUpdates={onCheckUpdates}
                  isUpdateBlocked={isUpdateBlocked}
                  onPostponeUpdate={onPostponeUpdate}
                  onIgnoreUpdate={onIgnoreUpdate}
                  onTriggerUpdate={onTriggerUpdate}
                  isX40AutoUpdate={isX40AutoUpdate}
                  isUpdatingX40={isUpdatingX40}
                  onOpenPublicWindow={onOpenPublicWindow}
                />
                {!showDesktopRail && isMobileDevice && onExitAdminMode && (
                  <Card padding="sm" className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-app-text-muted tabular-nums">
                      v{currentVersion}
                    </span>
                    <Button size="sm" variant="subtle" onClick={onExitAdminMode}>
                      <LogOut size={14} aria-hidden="true" />
                      <span>Quitter Admin</span>
                    </Button>
                  </Card>
                )}
              </div>
            </ScrollZone>
          )}
        </main>
      </div>

      {/* Navigation mobile & paysage court: compacte 5 onglets sans débordement */}
      {!showDesktopRail && (
        <nav
          aria-label="Navigation administrateur"
          className="relative z-30 shrink-0 bg-app-header border-t border-app-card-border px-1 py-1 safe-pb clavier:hidden"
        >
          <div className="grid grid-cols-5 gap-0.5 max-w-3xl mx-auto">
            {TOWER_HUBS.map((hub) => {
              const Icon = hub.icon;
              const active = activeHub === hub.id;
              const indicator = hasMobileIndicator(hub.id);
              return (
                <button
                  key={hub.id}
                  type="button"
                  data-testid={`tower-nav-${hub.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNavClick(hub.id)}
                  className={`relative min-h-11 court:min-h-9 px-0.5 py-1 rounded-xl flex flex-col court:flex-row items-center justify-center gap-0.5 court:gap-1.5 min-w-0 cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'bg-primary text-secondary font-bold shadow-xs'
                      : 'text-app-text-muted hover:text-app-text'
                  }`}
                >
                  <span className="relative shrink-0">
                    <Icon size={16} aria-hidden="true" />
                    {indicator && !active && (
                      <span
                        className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="text-micro leading-none font-semibold max-w-full break-words text-center">
                    {hub.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
