import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  HardDriveDownload,
  Layers,
  Upload,
  Users
} from 'lucide-react';
import type { EventSettings, RestartersUpcomingEvent } from '../../types';
import type { SqliteBackupStatus } from '../../utils/sqliteBackup';
import type { FileBackupState } from '../../utils/backupFile';
import { downloadMultiEventBackup } from '../../utils/backupFile';
import { downloadAllContactsXlsx } from '../../utils/contactExport';
import { exportConsolidatedMultiEventXlsx, exportEventImpactFile } from '../../utils/impactReport';
import {
  downloadOdooExampleXlsx,
  exportEventsToOdoo,
  exportRegistrationsToOdoo
} from '../../utils/odooEventExchange';
import {
  fetchRestartersGroupEvents,
  getRestartersGroupId,
  splitUpcomingAndRecentEvents
} from '../../services/restartersService';
import { defaultStatusForDate, todayIsoDate } from '../../utils/eventStatus';
import type { ImportCommitResult, ImportPreviewBundle } from '../../utils/universalImport';
import RestartersSettingsCard from './RestartersSettingsCard';
import { RestartersPublishPanel } from '../shared/RestartersPublishModal';
import { ImportPreviewPanel } from '../shared/ImportPreviewModal';
import { ImpactReportPanel } from '../shared/ImpactReportModal';
import Card from '../shared/Card';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import EmptyState from '../shared/EmptyState';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

export type DataHubSubTab = 'import_export' | 'impact' | 'restarters';

export interface DataExchangeHubProps {
  /** Événement actif si ouvert depuis un événement ; null si ouvert depuis la Tour de contrôle */
  activeEvent?: EventSettings | null;
  allEvents: EventSettings[];
  onTriggerFileImport: () => void;
  onCreateEventFromRestarters?: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  onOpenImpactReport?: (evt: EventSettings) => void;
  onCloseParentModal?: () => void;
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  fileBackupState?: FileBackupState;
  onFileBackupClick?: () => void;
  /** Sous-onglet initial ou piloté de l'extérieur */
  initialSubTab?: DataHubSubTab;
  /** Portée initiale ('__all__' ou ID d'événement) */
  initialScopeId?: string;
  /** Aperçu d'import en cours à afficher inline en haut de Import & Export */
  importBundle?: ImportPreviewBundle | null;
  onCancelImport?: () => void;
  onImportCommitted?: (result: ImportCommitResult) => void | Promise<void>;
}

const SUB_TABS: ReadonlyArray<{
  id: DataHubSubTab;
  label: string;
  testId: string;
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
}> = [
  { id: 'import_export', label: 'Import & Export', testId: 'tab-data-import-export', icon: FileSpreadsheet },
  { id: 'impact', label: "Rapport d'impact", testId: 'tab-data-impact', icon: BarChart3 },
  { id: 'restarters', label: 'Restarters & ORDS', testId: 'tab-data-restarters', icon: Globe }
];

export default function DataExchangeHub({
  activeEvent = null,
  allEvents,
  onTriggerFileImport,
  onCreateEventFromRestarters,
  onCloseParentModal,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  onFileBackupClick,
  initialSubTab = 'import_export',
  initialScopeId,
  importBundle = null,
  onCancelImport,
  onImportCommitted
}: DataExchangeHubProps) {
  const [subTab, setSubTab] = useState<DataHubSubTab>(initialSubTab);
  const [scopeId, setScopeId] = useState<string>(
    () => initialScopeId ?? (activeEvent ? activeEvent.id : '__all__')
  );
  const [includeOdooAnswers, setIncludeOdooAnswers] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Import calendrier Restarters.net inline
  const [showRestartersPicker, setShowRestartersPicker] = useState(false);
  const [loadingRestarters, setLoadingRestarters] = useState(false);
  const [restartersEvents, setRestartersEvents] = useState<RestartersUpcomingEvent[]>([]);
  const [restartersImportType, setRestartersImportType] = useState<'reparothon' | 'install_fest_linux'>('reparothon');
  const [showPastRestarters, setShowPastRestarters] = useState(false);

  // Publication Restarters.net inline (zéro modale)
  const [showPublishPanel, setShowPublishPanel] = useState(false);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (importBundle) {
      setSubTab('import_export');
    }
  }, [importBundle]);

  useEffect(() => {
    if (initialScopeId !== undefined) {
      setScopeId(initialScopeId);
    } else if (activeEvent) {
      setScopeId(activeEvent.id);
    }
  }, [initialScopeId, activeEvent?.id]);

  // Garde la portée cohérente si un événement sélectionné est supprimé
  useEffect(() => {
    if (scopeId !== '__all__' && !allEvents.some((e) => e.id === scopeId)) {
      setScopeId(activeEvent?.id ?? (allEvents.length === 1 ? allEvents[0].id : '__all__'));
    }
  }, [allEvents, scopeId, activeEvent?.id]);

  const effectiveScopeValue = useMemo(() => {
    if (allEvents.length === 1) return allEvents[0].id;
    return scopeId;
  }, [allEvents, scopeId]);

  const selectedEvent = useMemo(() => {
    if (effectiveScopeValue === '__all__') {
      return activeEvent || (allEvents.length === 1 ? allEvents[0] : null);
    }
    return allEvents.find((e) => e.id === effectiveScopeValue) || activeEvent || null;
  }, [effectiveScopeValue, allEvents, activeEvent]);

  const impactTargetEvent = useMemo(() => {
    return selectedEvent || allEvents[0] || null;
  }, [selectedEvent, allEvents]);

  const targetEventIds = useMemo(() => {
    if (effectiveScopeValue === '__all__') return allEvents.map((e) => e.id);
    return selectedEvent ? [selectedEvent.id] : allEvents.map((e) => e.id);
  }, [effectiveScopeValue, allEvents, selectedEvent]);

  const restartersTargetEvent = useMemo(() => {
    if (
      selectedEvent &&
      (selectedEvent.type === 'reparothon' || selectedEvent.type === 'install_fest_linux')
    ) {
      return selectedEvent;
    }
    return allEvents.find((e) => e.type === 'reparothon' || e.type === 'install_fest_linux') || null;
  }, [selectedEvent, allEvents]);

  const linkedRestartersId =
    restartersTargetEvent &&
    typeof restartersTargetEvent.extraData?.restartersEventId === 'number' &&
    restartersTargetEvent.extraData.restartersEventId > 0
      ? restartersTargetEvent.extraData.restartersEventId
      : null;

  const handleOpenRestartersCalendar = async () => {
    if (showRestartersPicker) {
      setShowRestartersPicker(false);
      return;
    }
    setShowRestartersPicker(true);
    setLoadingRestarters(true);
    try {
      const list = await fetchRestartersGroupEvents(getRestartersGroupId());
      setRestartersEvents(list);
      if (list.length === 0) {
        showToast('Aucun événement trouvé pour ce groupe sur Restarters.net.', 'info');
      }
    } catch {
      setRestartersEvents([]);
      showToast('Restarters.net injoignable (mode hors-ligne ?).', 'warning');
    } finally {
      setLoadingRestarters(false);
    }
  };

  const handlePickRestartersEvent = (ev: RestartersUpcomingEvent) => {
    if (!onCreateEventFromRestarters) return;
    const isoDate =
      ev.start && /^\d{4}-\d{2}-\d{2}/.test(ev.start) ? ev.start.slice(0, 10) : todayIsoDate();
    onCreateEventFromRestarters({
      name: ev.title.trim() || 'Réparothon Insertech',
      type: restartersImportType,
      date: isoDate,
      status: defaultStatusForDate(isoDate),
      location: ev.location?.trim() || 'Montréal, QC',
      place: ev.location?.trim() || undefined,
      partner: 'Insertech',
      extraData: {
        restartersEventId: ev.id,
        restartersGroupId: getRestartersGroupId()
      }
    });
    setShowRestartersPicker(false);
    onCloseParentModal?.();
    showToast(`Événement Restarters #${ev.id} importé et ouvert.`, 'success');
  };

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="@container space-y-4">
      {/* Barre supérieure unique : 3 sous-onglets segmentés + sélecteur de portée */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sections Données et Impact"
          className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border"
        >
          {SUB_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={tab.testId}
                onClick={() => setSubTab(tab.id)}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-primary text-secondary'
                    : 'text-app-text hover:bg-app-card'
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{tab.label}</span>
                {tab.id === 'import_export' && importBundle && !active && (
                  <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {allEvents.length > 0 && (
          <div className="min-w-52 max-w-full flex-1 @md:flex-none">
            <label htmlFor="hub-export-scope" className={fieldLabelClass}>
              Portée
            </label>
            <select
              id="hub-export-scope"
              data-testid="select-hub-export-scope"
              value={effectiveScopeValue}
              onChange={(e) => setScopeId(e.target.value)}
              className={fieldInputClass}
            >
              {allEvents.length > 1 && (
                <option value="__all__">Tous les événements ({allEvents.length})</option>
              )}
              {allEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.date})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* =====================================================================
          SOUS-VUE 1 : IMPORT & EXPORT
         ===================================================================== */}
      {subTab === 'import_export' && (
        <div className="space-y-4">
          {importBundle && (
            <ImportPreviewPanel
              bundle={importBundle}
              existingEvents={allEvents}
              onCancel={onCancelImport ?? (() => {})}
              onCommitted={onImportCommitted ?? (() => {})}
            />
          )}

          {/* Importation fichier */}
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
                <Upload size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                <span>Importation</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={importBundle ? 'secondary' : 'primary'}
                size="md"
                data-testid="btn-hub-import-file"
                title="Odoo 17 (event.event ou event.registration), Excel (.xlsx), CSV ou sauvegarde JSON"
                onClick={() => {
                  onCloseParentModal?.();
                  onTriggerFileImport();
                }}
              >
                <Upload size={15} aria-hidden="true" />
                <span>Importer un fichier</span>
              </Button>

              <Button
                variant="subtle"
                size="md"
                data-testid="btn-download-odoo-example"
                title="Télécharger un classeur Excel exemple au format Odoo 17"
                onClick={() => void downloadOdooExampleXlsx()}
              >
                <FileSpreadsheet size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Modèle Odoo (.xlsx)</span>
              </Button>
            </div>
          </Card>

          {/* Exportation & Sauvegardes */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
                <Download size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                <span>Exportation &amp; Sauvegardes</span>
              </h3>

              {(sqliteStatus !== 'unavailable' || (fileBackupState !== 'unsupported' && onFileBackupClick)) && (
                <div className="flex flex-wrap items-center gap-2">
                  {sqliteStatus !== 'unavailable' && (
                    <Badge
                      tone={sqliteStatus === 'error' ? 'warning' : 'success'}
                      title="Base SQLite hors navigateur enregistrée automatiquement par le lanceur PC"
                    >
                      <Database size={13} aria-hidden="true" />
                      <span>
                        {sqliteStatus === 'error'
                          ? 'SQLite hors ligne'
                          : `SQLite${sqliteSavedAt ? ` ${new Date(sqliteSavedAt).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}` : ' à jour'}`}
                      </span>
                    </Badge>
                  )}
                  {fileBackupState !== 'unsupported' && onFileBackupClick && (
                    <Button
                      variant="subtle"
                      size="sm"
                      title="Enregistrer automatiquement une copie locale de secours sur le disque"
                      onClick={onFileBackupClick}
                    >
                      <HardDriveDownload size={14} className="text-app-primary-ink" aria-hidden="true" />
                      <span>{fileBackupState === 'on' ? 'Secours disque actif' : 'Secours disque'}</span>
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Bloc Odoo 17 CE */}
            {allEvents.length > 0 && (
              <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="text-xs font-bold text-app-text"
                    title="2 fichiers compatibles mise à jour Odoo 17 : Événements (12 colonnes + id, étiquettes sur 1 ligne) et Participants (8 colonnes avec IDs externes)"
                  >
                    Odoo 17 CE
                  </span>
                  <Badge
                    tone="neutral"
                    title="Événements (event.event) et Participants (event.registration)"
                  >
                    2 fichiers compatibles mise à jour
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-odoo-xlsx"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('odoo-ev-xlsx', async () => {
                        try {
                          const res = await exportEventsToOdoo(targetEventIds, 'xlsx');
                          if (res.status === 'enregistre') {
                            showToast(`Événements Odoo exportés (${res.eventCount}) : ${res.fileName}`, 'success');
                          }
                        } catch {
                          showToast("Erreur lors de l'export Événements Odoo.", 'error');
                        }
                      })
                    }
                  >
                    <FileSpreadsheet size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Événements Odoo (.xlsx)</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-odoo-csv"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('odoo-ev-csv', async () => {
                        try {
                          const res = await exportEventsToOdoo(targetEventIds, 'csv');
                          if (res.status === 'enregistre') {
                            showToast(`Événements Odoo exportés (${res.eventCount}) : ${res.fileName}`, 'success');
                          }
                        } catch {
                          showToast("Erreur lors de l'export Événements Odoo.", 'error');
                        }
                      })
                    }
                  >
                    <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Événements Odoo (.csv)</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-odoo-registrations-xlsx"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('odoo-reg-xlsx', async () => {
                        try {
                          const res = await exportRegistrationsToOdoo(targetEventIds, 'xlsx', {
                            includeAnswers: includeOdooAnswers
                          });
                          if (res.status === 'enregistre') {
                            showToast(
                              `Participants Odoo exportés (${res.participantCount}) : ${res.fileName}`,
                              'success'
                            );
                          }
                        } catch {
                          showToast("Erreur lors de l'export Participants Odoo.", 'error');
                        }
                      })
                    }
                  >
                    <Users size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Participants Odoo (.xlsx)</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-odoo-registrations-csv"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('odoo-reg-csv', async () => {
                        try {
                          const res = await exportRegistrationsToOdoo(targetEventIds, 'csv', {
                            includeAnswers: includeOdooAnswers
                          });
                          if (res.status === 'enregistre') {
                            showToast(
                              `Participants Odoo exportés (${res.participantCount}) : ${res.fileName}`,
                              'success'
                            );
                          }
                        } catch {
                          showToast("Erreur lors de l'export Participants Odoo.", 'error');
                        }
                      })
                    }
                  >
                    <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Participants Odoo (.csv)</span>
                  </Button>
                </div>

                <label
                  className="inline-flex items-center gap-2 text-xs text-app-text-muted cursor-pointer"
                  title="Décocher pour un réimport direct des statuts de présence dans Odoo 17 sans dupliquer les réponses"
                >
                  <input
                    type="checkbox"
                    data-testid="chk-odoo-include-answers"
                    checked={includeOdooAnswers}
                    onChange={(e) => setIncludeOdooAnswers(e.target.checked)}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <span>Inclure les réponses (registration_answer_ids)</span>
                </label>
              </div>
            )}

            {/* Contacts, Bilan consolidé & Sauvegarde JSON */}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="md"
                data-testid="btn-hub-export-contacts"
                disabled={busyAction !== null}
                onClick={() =>
                  void runAction('contacts', async () => {
                    try {
                      const count = await downloadAllContactsXlsx();
                      if (count === 0) {
                        showToast('Aucune fiche de contact à exporter.', 'info');
                      } else if (count > 0) {
                        showToast(
                          `${count} fiche${count > 1 ? 's' : ''} de contact exportée${count > 1 ? 's' : ''}.`,
                          'success'
                        );
                      }
                    } catch {
                      showToast("Impossible d'exporter les contacts.", 'error');
                    }
                  })
                }
              >
                <Users size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Contacts (.xlsx)</span>
              </Button>

              {allEvents.length > 0 && (
                <Button
                  variant="secondary"
                  size="md"
                  data-testid="btn-hub-consolidated-xlsx"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void runAction('consolidated', async () => {
                      try {
                        const file = await exportConsolidatedMultiEventXlsx(targetEventIds);
                        showToast(`Bilan consolidé exporté : ${file}`, 'success');
                      } catch {
                        showToast("Erreur lors de l'export consolidé.", 'error');
                      }
                    })
                  }
                >
                  <Layers size={15} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Bilan consolidé (.xlsx)</span>
                </Button>
              )}

              {allEvents.length > 0 && (
                <Button
                  variant="secondary"
                  size="md"
                  data-testid="btn-hub-backup-json"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void runAction('backup-json', async () => {
                      try {
                        const res = await downloadMultiEventBackup(targetEventIds);
                        if (res.status === 'enregistre') {
                          showToast(
                            `Sauvegarde JSON (${res.count} événement${res.count > 1 ? 's' : ''}) : ${res.fileName}`,
                            'success'
                          );
                        }
                      } catch {
                        showToast('Erreur lors de la sauvegarde JSON.', 'error');
                      }
                    })
                  }
                >
                  <HardDriveDownload size={15} className="text-app-primary-ink" aria-hidden="true" />
                  <span>
                    Sauvegarde JSON ({targetEventIds.length} événement{targetEventIds.length > 1 ? 's' : ''})
                  </span>
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* =====================================================================
          SOUS-VUE 2 : RAPPORT D'IMPACT (INLINE)
         ===================================================================== */}
      {subTab === 'impact' && (
        <div className="space-y-4">
          {!impactTargetEvent ? (
            <EmptyState
              icon={BarChart3}
              title="Aucun événement"
              description="Créez ou importez un événement pour consulter son rapport d'impact."
            />
          ) : (
            <>
              {effectiveScopeValue === '__all__' && allEvents.length > 1 && (
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <label htmlFor="impact-event-pick" className="text-xs font-bold text-app-text">
                      Événement affiché
                    </label>
                    <select
                      id="impact-event-pick"
                      value={impactTargetEvent.id}
                      onChange={(e) => setScopeId(e.target.value)}
                      className={fieldInputClass}
                    >
                      {allEvents.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.date})
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('consolidated-impact', async () => {
                        try {
                          const file = await exportConsolidatedMultiEventXlsx();
                          showToast(`Bilan consolidé exporté : ${file}`, 'success');
                        } catch {
                          showToast("Erreur lors de l'export consolidé.", 'error');
                        }
                      })
                    }
                  >
                    <Layers size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Bilan consolidé (.xlsx)</span>
                  </Button>
                </div>
              )}

              <ImpactReportPanel event={impactTargetEvent} />
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          SOUS-VUE 3 : RESTARTERS & ORDS (INLINE, ZÉRO MODALE)
         ===================================================================== */}
      {subTab === 'restarters' && (
        <div className="space-y-4">
          <RestartersSettingsCard />

          {onCreateEventFromRestarters && (
            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
                    <Globe size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                    <span>Calendrier Restarters.net</span>
                  </h3>
                  <Badge tone="neutral">Groupe #{getRestartersGroupId()}</Badge>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="btn-import-restarters-event"
                  onClick={() => void handleOpenRestartersCalendar()}
                >
                  <Globe size={14} className="text-app-primary-ink" aria-hidden="true" />
                  <span>
                    {showRestartersPicker ? 'Masquer le calendrier' : 'Importer depuis Restarters.net'}
                  </span>
                </Button>
              </div>

              {showRestartersPicker && (
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-app-text">Type local à créer</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['reparothon', 'install_fest_linux'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setRestartersImportType(t)}
                          className={`min-h-9 px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                            restartersImportType === t
                              ? 'bg-primary text-secondary border-primary'
                              : 'bg-app-card text-app-text border-app-card-border'
                          }`}
                        >
                          {t === 'reparothon' ? 'Réparothon' : 'Install Fest Linux'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {loadingRestarters ? (
                    <p className="py-4 text-center text-xs text-app-text-muted">
                      Chargement des événements Restarters.net…
                    </p>
                  ) : (
                    (() => {
                      const { upcoming, recent } = splitUpcomingAndRecentEvents(restartersEvents);
                      const visibleRecent = showPastRestarters ? recent.slice(0, 15) : [];
                      return (
                        <ScrollZone className="max-h-60 space-y-2 pr-1">
                          {upcoming.length > 0 && (
                            <p className="text-micro font-bold text-app-primary-ink">
                              À venir ({upcoming.length})
                            </p>
                          )}
                          {upcoming.map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              data-testid={`restarters-event-pick-${ev.id}`}
                              onClick={() => handlePickRestartersEvent(ev)}
                              className="w-full p-2.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                            >
                              <div className="min-w-0">
                                <span className="font-display font-bold text-sm text-app-text block break-words">
                                  {ev.title}
                                </span>
                                <span className="text-xs text-app-text-muted block break-words">
                                  {ev.start.slice(0, 10)} • {ev.location}
                                </span>
                              </div>
                              <Badge tone="info">#{ev.id}</Badge>
                            </button>
                          ))}

                          {recent.length > 0 && (
                            <div className="pt-1 space-y-2">
                              <button
                                type="button"
                                onClick={() => setShowPastRestarters((v) => !v)}
                                className="text-xs font-semibold text-app-primary-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ChevronDown
                                  size={14}
                                  className={showPastRestarters ? 'rotate-180 transition-transform' : 'transition-transform'}
                                  aria-hidden="true"
                                />
                                <span>
                                  {showPastRestarters
                                    ? 'Masquer les événements récents'
                                    : `Voir les événements récents (${Math.min(recent.length, 15)})`}
                                </span>
                              </button>
                              {visibleRecent.map((ev) => (
                                <button
                                  key={ev.id}
                                  type="button"
                                  data-testid={`restarters-event-pick-${ev.id}`}
                                  onClick={() => handlePickRestartersEvent(ev)}
                                  className="w-full p-2.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                                >
                                  <div className="min-w-0">
                                    <span className="font-display font-bold text-sm text-app-text block break-words">
                                      {ev.title}
                                    </span>
                                    <span className="text-xs text-app-text-muted block break-words">
                                      {ev.start.slice(0, 10)} • {ev.location}
                                    </span>
                                  </div>
                                  <Badge tone="neutral">#{ev.id}</Badge>
                                </button>
                              ))}
                            </div>
                          )}

                          {upcoming.length === 0 && recent.length === 0 && (
                            <p className="py-4 text-center text-xs text-app-text-muted">
                              Aucun événement disponible sur Restarters.net.
                            </p>
                          )}
                        </ScrollZone>
                      );
                    })()
                  )}
                </div>
              )}
            </Card>
          )}

          {restartersTargetEvent && (
            <div className="space-y-4">
              <Card padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h3
                      className="font-display font-bold text-base text-app-text text-balance"
                      title="Export Open Repair Data Standard v0.3 anonymisé Loi 25 et publication directe ou simulée vers Restarters.net"
                    >
                      Publication &amp; ORDS v0.3
                    </h3>
                    <Badge tone="neutral">{restartersTargetEvent.name}</Badge>
                  </div>
                  {linkedRestartersId && <Badge tone="success">Lié #{linkedRestartersId}</Badge>}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={showPublishPanel ? 'subtle' : 'secondary'}
                    size="sm"
                    data-testid="btn-open-restarters-publish"
                    onClick={() => setShowPublishPanel((prev) => !prev)}
                  >
                    <Globe size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>
                      {showPublishPanel ? 'Masquer la publication' : 'Publier sur Restarters.net'}
                    </span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-ords-csv"
                    title="Exporter les réparations terminées au format Open Repair Data Standard v0.3 (CSV, anonymisé Loi 25)"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('ords-csv', async () => {
                        try {
                          const file = await exportEventImpactFile(restartersTargetEvent, 'ords_csv');
                          showToast(`Export ORDS exporté : ${file}`, 'success');
                        } catch {
                          showToast("Erreur lors de l'export ORDS CSV.", 'error');
                        }
                      })
                    }
                  >
                    <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>ORDS v0.3 (CSV)</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="btn-export-ords-json"
                    title="Exporter les réparations terminées au format Open Repair Data Standard v0.3 (JSON, anonymisé Loi 25)"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('ords-json', async () => {
                        try {
                          const file = await exportEventImpactFile(restartersTargetEvent, 'ords_json');
                          showToast(`Export ORDS exporté : ${file}`, 'success');
                        } catch {
                          showToast("Erreur lors de l'export ORDS JSON.", 'error');
                        }
                      })
                    }
                  >
                    <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>ORDS v0.3 (JSON)</span>
                  </Button>
                </div>
              </Card>

              {showPublishPanel && (
                <RestartersPublishPanel
                  event={restartersTargetEvent}
                  onClose={() => setShowPublishPanel(false)}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
