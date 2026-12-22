import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  EllipsisVertical,
  FileSpreadsheet,
  HandHeart,
  HardDriveDownload,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
  Wifi,
  BarChart3
} from 'lucide-react';
import type { EventSettings, EventStatus } from '../../types';
import type { SyncIndicatorColor } from '../../network';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import type { EventLiveSummary, KpiTone } from '../../utils/adminMetrics';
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
import MoreMenu from '../shared/MoreMenu';
import ScrollZone from '../shared/ScrollZone';
import { confirmDialog } from '../shared/ConfirmDialog';
import { showToast } from '../shared/Toast';
import { exportEventsToOdoo, exportRegistrationsToOdoo } from '../../utils/odooEventExchange';
import { downloadMultiEventBackup } from '../../utils/backupFile';

interface AdminControlTowerProps {
  events: EventSettings[];
  summaries: Record<string, EventLiveSummary>;
  onOpenEvent: (evt: EventSettings) => void;
  onCreateNew: () => void;
  onChangeStatus: (evt: EventSettings, status: EventStatus) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onOpenImpactReport: (evt: EventSettings) => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  onOpenNetModal: () => void;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  onExportAllContacts: () => Promise<void>;
  onOpenMobileInstall: () => void;
  onTriggerJsonImport: () => void;
  onOpenVolunteerSurvey: () => void;
  onCheckUpdates: () => void;
  isCheckingUpdate: boolean;
  availableRelease: ReleaseUpdateInfo | null;
  isUpdateDismissed: boolean;
  onOpenUpdateModal: () => void;
  mismatchedClientVersions: string[];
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
  onOpenEvent,
  onCreateNew,
  onChangeStatus,
  onDeleteEvent,
  onOpenImpactReport,
  netStatus,
  sessionCode,
  syncColor,
  onOpenNetModal,
  isLightTheme,
  onToggleTheme,
  onExportAllContacts,
  onOpenMobileInstall,
  onTriggerJsonImport,
  onOpenVolunteerSurvey,
  onCheckUpdates,
  isCheckingUpdate,
  availableRelease,
  isUpdateDismissed,
  onOpenUpdateModal,
  mismatchedClientVersions,
  currentVersion,
  isMobileDevice = false,
  onExitAdminMode
}: AdminControlTowerProps) {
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

  // Si aucune activité n'est « En cours » au premier chargement mais qu'il en existe ailleurs, basculer dessus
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

  return (
    <div className="h-dvh bg-app-bg text-app-text flex flex-col overflow-hidden safe-pt relative">
      {holidayEnabled && <HolidaySnowLayer density="subtle" />}
      {/* En-tête Tour de contrôle sobre (1 ligne compacte) */}
      <header className="relative shrink-0 z-30 bg-app-header border-b border-app-card-border backdrop-blur-xs">
        {holidayEnabled && <HolidayGarlandBar variant="compact" />}
        <div className="h-14 min-h-14 court:h-11 court:min-h-11 px-2.5 sm:px-5 flex items-center justify-between gap-2 max-w-7xl mx-auto">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="shrink-0">
              <BrandLogo size="md" alt="Insertech Événements" />
            </div>
            <div className="min-w-0 flex items-center gap-1.5 sm:block">
              <h1 className="text-sm sm:text-base font-bold font-display text-app-text leading-tight flex items-center gap-1.5">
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
              <p className="text-micro text-app-text-muted max-sm:hidden court:hidden">
                Vue d'ensemble et pilotage multi-événements
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {availableRelease && !isUpdateDismissed && (
              <Button
                variant="subtle"
                size="sm"
                onClick={onOpenUpdateModal}
                className="max-md:hidden !bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink"
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>v{availableRelease.version}</span>
              </Button>
            )}

            <Button
              size="icon-sm"
              onClick={onOpenNetModal}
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
              onClick={onCreateNew}
              className="min-h-9 sm:min-h-10 px-2.5 sm:px-4 shrink-0"
            >
              <Plus size={15} aria-hidden="true" />
              <span className="sm:hidden">Nouveau</span>
              <span className="hidden sm:inline">Nouvel événement</span>
            </Button>

            <MoreMenu
              iconOnly
              label="Menu administrateur"
              alert={mismatchedClientVersions.length > 0 || Boolean(availableRelease && !isUpdateDismissed)}
            >
              {(close) => (
                <>
                  {mismatchedClientVersions.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-warning-soft border border-warning-border text-warning text-micro font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <span>Tablette en {mismatchedClientVersions[0]} (PC {currentVersion})</span>
                    </div>
                  )}
                  <Button
                    size="sm"
                    onClick={() => {
                      close();
                      onToggleTheme();
                    }}
                    className="w-full !justify-start"
                  >
                    {isLightTheme ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                    <span>{isLightTheme ? 'Thème sombre' : 'Thème clair'}</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      close();
                      void onExportAllContacts();
                    }}
                    className="w-full !justify-start"
                  >
                    <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Exporter tous les contacts (.xlsx)</span>
                  </Button>
                  <Button
                    size="sm"
                    data-testid="btn-tower-import-file"
                    onClick={() => {
                      close();
                      onTriggerJsonImport();
                    }}
                    className="w-full !justify-start"
                  >
                    <Upload size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Importer (Odoo, Excel, JSON…)</span>
                  </Button>
                  {events.length > 0 && (
                    <>
                      <Button
                        size="sm"
                        data-testid="btn-tower-export-odoo"
                        onClick={async () => {
                          close();
                          try {
                            const res = await exportEventsToOdoo(
                              events.map((e) => e.id),
                              'xlsx'
                            );
                            if (res.status === 'enregistre') {
                              showToast(`Événements Odoo (${res.eventCount}) : ${res.fileName}`, 'success');
                            }
                          } catch {
                            showToast("Erreur lors de l'export Odoo.", 'error');
                          }
                        }}
                        className="w-full !justify-start"
                      >
                        <FileSpreadsheet size={14} className="text-app-primary-ink" aria-hidden="true" />
                        <span>Événements Odoo (.xlsx)</span>
                      </Button>
                      <Button
                        size="sm"
                        data-testid="btn-tower-export-odoo-registrations"
                        onClick={async () => {
                          close();
                          try {
                            const res = await exportRegistrationsToOdoo(
                              events.map((e) => e.id),
                              'xlsx',
                              { includeAnswers: false }
                            );
                            if (res.status === 'enregistre') {
                              showToast(`Participants Odoo (${res.participantCount}) : ${res.fileName}`, 'success');
                            }
                          } catch {
                            showToast("Erreur lors de l'export Participants Odoo.", 'error');
                          }
                        }}
                        className="w-full !justify-start"
                      >
                        <Users size={14} className="text-app-primary-ink" aria-hidden="true" />
                        <span>Participants Odoo (.xlsx)</span>
                      </Button>
                      <Button
                        size="sm"
                        data-testid="btn-tower-backup-json"
                        onClick={async () => {
                          close();
                          try {
                            const res = await downloadMultiEventBackup(events.map((e) => e.id));
                            if (res.status === 'enregistre') {
                              showToast(`Sauvegarde complète (${res.count} événements) : ${res.fileName}`, 'success');
                            }
                          } catch {
                            showToast('Erreur lors de la sauvegarde JSON.', 'error');
                          }
                        }}
                        className="w-full !justify-start"
                      >
                        <HardDriveDownload size={14} className="text-app-primary-ink" aria-hidden="true" />
                        <span>Sauvegarde JSON (tous les événements)</span>
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    onClick={() => {
                      close();
                      onOpenVolunteerSurvey();
                    }}
                    className="w-full !justify-start"
                  >
                    <HandHeart size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Devenir bénévole</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      close();
                      onOpenMobileInstall();
                    }}
                    className="w-full !justify-start"
                  >
                    <Smartphone size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>App Mobile (PWA & APK)</span>
                  </Button>
                  <Button
                    size="sm"
                    disabled={isCheckingUpdate}
                    onClick={() => {
                      close();
                      onCheckUpdates();
                    }}
                    className="w-full !justify-start"
                  >
                    <RefreshCw
                      size={14}
                      className={isCheckingUpdate ? 'animate-spin text-app-primary-ink' : 'text-app-primary-ink'}
                      aria-hidden="true"
                    />
                    <span>Rechercher une mise à jour</span>
                  </Button>
                  {isMobileDevice && onExitAdminMode && (
                    <Button
                      size="sm"
                      onClick={() => {
                        close();
                        onExitAdminMode();
                      }}
                      className="w-full !justify-start"
                    >
                      <LogOut size={14} className="text-app-text-muted" aria-hidden="true" />
                      <span>Quitter le mode Administrateur</span>
                    </Button>
                  )}
                  <span className="px-2 pt-1 text-micro text-app-text-muted">
                    Hors-ligne autonome • v{currentVersion}
                  </span>
                </>
              )}
            </MoreMenu>
          </div>
        </div>
      </header>

      {/* Filtres d'état (En cours / À venir / Terminés / Archivés) sur 1 ligne sans débordement */}
      <div className="relative z-10 shrink-0 border-b border-app-card-border/50">
        <div
          role="tablist"
          aria-label="Filtrer les événements par état"
          className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 sm:gap-2 px-2 sm:px-5 pt-6 sm:pt-7 pb-2 sm:pb-2.5 court:pt-4 court:pb-1 max-w-7xl mx-auto"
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

      {/* Liste des événements pour le statut sélectionné */}
      <main className={`relative z-10 flex-1 min-h-0 flex flex-col max-w-7xl w-full mx-auto px-3 sm:px-5 pb-3 pt-2 court:py-2 ${holidayEnabled ? 'holiday-glass-surface' : ''}`}>
        <ScrollZone className="flex-1 min-h-0 pt-3.5">
          {filteredEvents.length === 0 ? (
            <EmptyState
              icon={events.length === 0 ? ShieldCheck : Layers}
              title={
                events.length === 0
                  ? 'Aucun événement pour le moment'
                  : `Aucun événement « ${EVENT_STATUS_LABELS[statusFilter]} »`
              }
              description={
                events.length === 0
                  ? 'Créez votre première activité en 3 étapes simples pour la piloter depuis votre cellulaire, tablette ou PC.'
                  : 'Créez une nouvelle activité ou consultez un autre état ci-dessus.'
              }
              actionLabel="Créer un événement"
              onAction={onCreateNew}
              className="mt-2"
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pb-2">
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
                            <h2 className="font-display font-bold text-base text-app-text truncate leading-tight">
                              {evt.name}
                            </h2>
                            <p className="text-micro text-app-text-muted truncate">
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
                          <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                            <MapPin size={12} className="text-app-primary-ink" aria-hidden="true" />
                            {evt.location}
                          </span>
                        )}
                      </div>

                      {/* 3 indicateurs vivants en un coup d'œil (Loi de Miller) */}
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {kpis.slice(0, 3).map((kpi) => (
                          <div
                            key={kpi.id}
                            className={`px-2 py-1.5 rounded-xl border text-center ${KPI_TONE_CLASSES[kpi.tone]}`}
                          >
                            <div className="font-display font-bold text-base sm:text-lg leading-tight tabular-nums">
                              {kpi.value}
                            </div>
                            <div className="text-micro font-medium truncate opacity-90">{kpi.label}</div>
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
          )}
        </ScrollZone>
      </main>
    </div>
  );
}
