import React, { useMemo, useState } from 'react';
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
import RestartersSettingsCard from './RestartersSettingsCard';
import RestartersPublishModal from '../shared/RestartersPublishModal';
import Modal from '../shared/Modal';
import Card from '../shared/Card';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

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
}

export default function DataExchangeHub({
  activeEvent = null,
  allEvents,
  onTriggerFileImport,
  onCreateEventFromRestarters,
  onOpenImpactReport,
  onCloseParentModal,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  onFileBackupClick
}: DataExchangeHubProps) {
  const [scopeId, setScopeId] = useState<string>(() => (activeEvent ? activeEvent.id : '__all__'));
  const [includeOdooAnswers, setIncludeOdooAnswers] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Import calendrier Restarters.net intégré directement sur la même page
  const [showRestartersPicker, setShowRestartersPicker] = useState(false);
  const [loadingRestarters, setLoadingRestarters] = useState(false);
  const [restartersEvents, setRestartersEvents] = useState<RestartersUpcomingEvent[]>([]);
  const [restartersImportType, setRestartersImportType] = useState<'reparothon' | 'install_fest_linux'>('reparothon');
  const [showPastRestarters, setShowPastRestarters] = useState(false);

  // Modale de publication Restarters.net
  const [showPublishModal, setShowPublishModal] = useState(false);

  const selectedEvent = useMemo(() => {
    if (scopeId === '__all__') {
      return activeEvent || (allEvents.length === 1 ? allEvents[0] : null);
    }
    return allEvents.find((e) => e.id === scopeId) || activeEvent || null;
  }, [scopeId, allEvents, activeEvent]);

  const targetEventIds = useMemo(() => {
    if (scopeId === '__all__') return allEvents.map((e) => e.id);
    return selectedEvent ? [selectedEvent.id] : allEvents.map((e) => e.id);
  }, [scopeId, allEvents, selectedEvent]);

  // Pour Restarters (publication & ORDS) : événement ciblé s'il est Réparothon ou Install Fest,
  // sinon le premier Réparothon/Install Fest disponible si portée "Tous"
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
    <div className="space-y-4">
      {/* =====================================================================
          BLOC 1 : IMPORTATION (Fichiers Odoo/Excel/CSV/JSON + Restarters.net)
         ===================================================================== */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Upload size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>Importation</span>
            </h3>
            <p className="text-xs text-app-text-muted mt-0.5">
              Importez ou mettez à jour depuis Odoo 17 (event.event &amp; event.registration), Excel, CSV, sauvegarde JSON ou le calendrier Restarters.net.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="md"
            data-testid="btn-hub-import-file"
            onClick={() => {
              onCloseParentModal?.();
              onTriggerFileImport();
            }}
          >
            <Upload size={15} aria-hidden="true" />
            <span>Importer un fichier (Odoo, Excel, JSON…)</span>
          </Button>

          {onCreateEventFromRestarters && (
            <Button
              variant="secondary"
              size="md"
              data-testid="btn-import-restarters-event"
              onClick={() => void handleOpenRestartersCalendar()}
            >
              <Globe size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>
                {showRestartersPicker ? 'Masquer Restarters.net' : 'Importer depuis Restarters.net'}
              </span>
            </Button>
          )}

          <Button
            variant="subtle"
            size="sm"
            data-testid="btn-download-odoo-example"
            onClick={() => void downloadOdooExampleXlsx()}
          >
            <FileSpreadsheet size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>Modèle Odoo (.xlsx)</span>
          </Button>
        </div>

        {showRestartersPicker && (
          <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-app-text">
                  Calendrier Restarters.net (groupe #{getRestartersGroupId()})
                </p>
                <p className="text-micro text-app-text-muted">
                  Choisissez le type local puis cliquez sur un événement pour le créer et le lier.
                </p>
              </div>
              <div className="flex gap-1.5">
                {(['reparothon', 'install_fest_linux'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRestartersImportType(t)}
                    className={`min-h-9 px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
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
                        className="w-full p-2.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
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
                            className="w-full p-2.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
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

      {/* =====================================================================
          BLOC 2 : EXPORTATION & SAUVEGARDES (Odoo 17, Rapports, Contacts, JSON)
         ===================================================================== */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Download size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>Exportation &amp; Sauvegardes</span>
            </h3>
            <p className="text-xs text-app-text-muted mt-0.5">
              Exportez vers Odoo 17, Excel, Contacts Loi 25 ou en sauvegarde JSON multi-événements.
            </p>
          </div>

          {allEvents.length > 0 && (
            <div className="min-w-52 max-w-full">
              <label htmlFor="hub-export-scope" className={fieldLabelClass}>
                Portée de l'exportation
              </label>
              <select
                id="hub-export-scope"
                data-testid="select-hub-export-scope"
                value={scopeId}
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

        {/* Odoo 17 CE (2 fichiers) */}
        {allEvents.length > 0 && (
          <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2.5">
            <div>
              <p className="text-xs font-bold text-app-text">
                Odoo 17 CE — 2 fichiers compatibles mise à jour
              </p>
              <p className="text-micro text-app-text-muted">
                Événements (12 col. + id, étiquettes sur 1 ligne) et Participants (8 col. avec IDs externes).
              </p>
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

            <label className="flex items-center gap-2 text-micro text-app-text-muted cursor-pointer">
              <input
                type="checkbox"
                data-testid="chk-odoo-include-answers"
                checked={includeOdooAnswers}
                onChange={(e) => setIncludeOdooAnswers(e.target.checked)}
                className="w-3.5 h-3.5 accent-primary cursor-pointer"
              />
              <span>
                Inclure les réponses (registration_answer_ids) — décocher pour un réimport direct des statuts dans Odoo
              </span>
            </label>
          </div>
        )}

        {/* Rapports, Contacts & Sauvegardes JSON */}
        <div className="flex flex-wrap gap-2">
          {selectedEvent && onOpenImpactReport && (
            <Button
              variant="secondary"
              size="md"
              data-testid="btn-open-impact-report"
              onClick={() => {
                onCloseParentModal?.();
                onOpenImpactReport(selectedEvent);
              }}
            >
              <BarChart3 size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Rapport d'Impact &amp; Excel</span>
            </Button>
          )}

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
                    showToast(`${count} fiche${count > 1 ? 's' : ''} de contact exportée${count > 1 ? 's' : ''}.`, 'success');
                  }
                } catch {
                  showToast("Impossible d'exporter les contacts.", 'error');
                }
              })
            }
          >
            <Users size={15} className="text-app-primary-ink" aria-hidden="true" />
            <span>Exporter tous les contacts (.xlsx)</span>
          </Button>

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

        {(sqliteStatus !== 'unavailable' || (fileBackupState !== 'unsupported' && onFileBackupClick)) && (
          <div className="pt-2 border-t border-app-card-border flex flex-wrap gap-2 items-center">
            {sqliteStatus !== 'unavailable' && (
              <Badge tone={sqliteStatus === 'error' ? 'warning' : 'success'}>
                <Database size={13} aria-hidden="true" />
                <span>
                  {sqliteStatus === 'error'
                    ? 'SQLite hors ligne'
                    : `SQLite à jour${sqliteSavedAt ? ` (${new Date(sqliteSavedAt).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })})` : ''}`}
                </span>
              </Badge>
            )}
            {fileBackupState !== 'unsupported' && onFileBackupClick && (
              <Button variant="subtle" size="sm" onClick={onFileBackupClick}>
                <HardDriveDownload size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>
                  {fileBackupState === 'on' ? 'Secours disque actif' : 'Configurer fichier de secours'}
                </span>
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* =====================================================================
          BLOC 3 : RESTARTERS.NET & ORDS v0.3 (Config, Historique, Publication, Exports ORDS)
         ===================================================================== */}
      <RestartersSettingsCard />

      {restartersTargetEvent && (
        <Card padding="md" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-app-text">
                Publication &amp; Open Repair Data (ORDS v0.3) — {restartersTargetEvent.name}
              </p>
              <p className="text-micro text-app-text-muted">
                Export anonymisé Loi 25 et publication directe ou simulée vers Restarters.net.
              </p>
            </div>
            {linkedRestartersId && <Badge tone="success">Lié #{linkedRestartersId}</Badge>}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              data-testid="btn-open-restarters-publish"
              onClick={() => setShowPublishModal(true)}
            >
              <Globe size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Publier sur Restarters.net</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              data-testid="btn-export-ords-csv"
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
      )}

      {restartersTargetEvent && (
        <RestartersPublishModal
          isOpen={showPublishModal}
          onClose={() => setShowPublishModal(false)}
          event={restartersTargetEvent}
        />
      )}
    </div>
  );
}

interface DataExchangeHubModalProps extends Omit<DataExchangeHubProps, 'onCloseParentModal'> {
  isOpen: boolean;
  onClose: () => void;
}

export function DataExchangeHubModal({ isOpen, onClose, ...hubProps }: DataExchangeHubModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import / Export & Restarters"
      icon={FileSpreadsheet}
      maxWidth="max-w-4xl"
    >
      <ScrollZone className="max-h-[75dvh] pr-1">
        <DataExchangeHub {...hubProps} onCloseParentModal={onClose} />
      </ScrollZone>
    </Modal>
  );
}
