import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileCode2,
  Download,
  Copy,
  Check,
  Leaf,
  Clock,
  Users,
  GraduationCap,
  Layers,
  Globe
} from 'lucide-react';
import Modal from './Modal';
import Button from './Button';
import Badge from './Badge';
import RestartersPublishModal from './RestartersPublishModal';
import { showToast } from './Toast';
import type { EventSettings, RestartersHistoricalStats } from '../../types';
import {
  computeCo2Equivalences,
  computeEventImpactSummary,
  exportConsolidatedMultiEventXlsx,
  exportEventImpactFile,
  formatExecutiveSummaryText,
  type EventImpactSummary,
  type ImpactExportFormat
} from '../../utils/impactReport';
import {
  getCachedRestartersHistory,
  onRestartersHistoryChange
} from '../../services/restartersService';
import { exportEventsToOdoo, exportRegistrationsToOdoo } from '../../utils/odooEventExchange';

interface ImpactReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventSettings;
}

export default function ImpactReportModal({ isOpen, onClose, event }: ImpactReportModalProps) {
  const [summary, setSummary] = useState<EventImpactSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [includeOdooAnswers, setIncludeOdooAnswers] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [historyStats, setHistoryStats] = useState<RestartersHistoricalStats | null>(() =>
    getCachedRestartersHistory()
  );

  useEffect(() => {
    setHistoryStats(getCachedRestartersHistory());
    return onRestartersHistoryChange((stats) => setHistoryStats(stats));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    computeEventImpactSummary(event)
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, event]);

  const handleDownload = async (format: ImpactExportFormat) => {
    setExportingFormat(format);
    try {
      const fileName = await exportEventImpactFile(event, format);
      showToast(`Rapport exporté : ${fileName}`, 'success');
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de la génération du rapport d'impact.", 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleConsolidated = async () => {
    setExportingFormat('consolidated');
    try {
      const fileName = await exportConsolidatedMultiEventXlsx();
      showToast(`Bilan consolidé exporté : ${fileName}`, 'success');
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de l'export consolidé.", 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportOdoo = async (format: 'xlsx' | 'csv') => {
    setExportingFormat(`odoo_${format}`);
    try {
      const res = await exportEventsToOdoo([event.id], format);
      if (res.status === 'enregistre') {
        showToast(`Événement Odoo exporté : ${res.fileName}`, 'success');
      }
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de l'exportation de l'événement vers Odoo.", 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportOdooRegistrations = async (format: 'xlsx' | 'csv') => {
    setExportingFormat(`odoo_reg_${format}`);
    try {
      const res = await exportRegistrationsToOdoo([event.id], format, {
        includeAnswers: includeOdooAnswers
      });
      if (res.status === 'enregistre') {
        showToast(`Participants Odoo exportés (${res.participantCount}) : ${res.fileName}`, 'success');
      }
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de l'exportation des participants vers Odoo.", 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleCopySummary = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(formatExecutiveSummaryText(summary));
      setCopied(true);
      showToast('Résumé exécutif copié dans le presse-papiers !', 'success');
      setTimeout(() => setCopied(false), 3000);
    } catch {
      showToast('Impossible de copier automatiquement.', 'warning');
    }
  };

  const supportsRestarters =
    event.type === 'reparothon' || event.type === 'install_fest_linux';
  const linkedRestartersId =
    typeof event.extraData?.restartersEventId === 'number' && event.extraData.restartersEventId > 0
      ? event.extraData.restartersEventId
      : null;
  const equivalences = summary ? computeCo2Equivalences(summary.co2eAvoidedKg) : null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Centre de Rapport d'Impact"
        icon={FileSpreadsheet}
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-app-card-border">
            <div>
              <p className="text-sm font-bold text-app-primary-ink">{event.name}</p>
              <p className="text-xs text-app-text-muted">
                {event.date} • {event.location}
                {event.partner ? ` • ${event.partner}` : ''}
              </p>
            </div>
            <Button variant="secondary" size="md" onClick={handleCopySummary} disabled={!summary}>
              {copied ? <Check size={15} className="text-app-primary-ink" /> : <Copy size={15} className="text-app-primary-ink" />}
              <span>{copied ? 'Résumé copié' : 'Copier le résumé exécutif'}</span>
            </Button>
          </div>

          {loading || !summary ? (
            <div className="py-8 text-center text-xs text-app-text-muted">Calcul des indicateurs d'impact…</div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Volet 1 : Écologie */}
                <div className="p-4 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2">
                  <div className="flex items-center justify-between gap-2 text-app-primary-ink font-display font-bold text-sm">
                    <span className="inline-flex items-center gap-2">
                      <Leaf size={15} />
                      <span>1. Impact écologique</span>
                    </span>
                    <span className="text-micro font-semibold text-app-text-muted">
                      ACV Restart Project
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-app-text-muted block">Appareils sauvés</span>
                      <strong className="text-base font-display text-app-text">
                        {summary.savedDevices} / {summary.totalDevices} ({summary.successRatePct}%)
                      </strong>
                    </div>
                    <div>
                      <span className="text-app-text-muted block">Poids & CO2e évité</span>
                      <strong className="text-base font-display text-app-primary-ink">
                        {summary.weightSavedKg} kg • {summary.co2eAvoidedKg} kg CO2e
                      </strong>
                    </div>
                  </div>
                  {equivalences && summary.co2eAvoidedKg > 0 && (
                    <p className="text-micro text-app-text-muted tabular-nums">
                      ≈ {equivalences.carKm} km en voiture évités ({equivalences.mtlQuebecRoundTrips} A/R Montréal–Québec)
                    </p>
                  )}
                </div>

            {/* Volet 2 : Opérations & Boutique */}
            <div className="p-4 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2">
              <div className="flex items-center gap-2 text-warning font-display font-bold text-sm">
                <Clock size={15} />
                <span>2. Opérations & boutique</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-app-text-muted block">Attente / Réparation</span>
                  <strong className="text-base font-display text-app-text">
                    {summary.avgWaitMinutes}m / {summary.avgRepairMinutes}m
                  </strong>
                </div>
                <div>
                  <span className="text-app-text-muted block">Pièces / Boutique</span>
                  <strong className="text-base font-display text-app-text">
                    {summary.partsOrientationsCount} / {summary.shopOrientationsCount}
                  </strong>
                </div>
              </div>
            </div>

            {/* Volet 3 : Mobilisation & Loi 25 */}
            <div className="p-4 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2">
              <div className="flex items-center gap-2 text-info font-display font-bold text-sm">
                <Users size={15} />
                <span>3. Mobilisation & Loi 25</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-app-text-muted block">Nouveaux bénévoles</span>
                  <strong className="text-base font-display text-app-text">{summary.newVolunteersCount}</strong>
                </div>
                <div>
                  <span className="text-app-text-muted block">Infolettre Loi 25</span>
                  <strong className="text-base font-display text-app-text">{summary.newsletterOptInsCount}</strong>
                </div>
              </div>
            </div>

            {/* Volet 4 : Pédagogie Formation */}
            <div className="p-4 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2">
              <div className="flex items-center gap-2 text-success font-display font-bold text-sm">
                <GraduationCap size={15} />
                <span>4. Pédagogie formation</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-app-text-muted block">Présence</span>
                  <strong className="text-base font-display text-app-text">
                    {summary.attendeesPresent}/{summary.attendeesRegistered} ({summary.presenceRatePct}%)
                  </strong>
                </div>
                <div>
                  <span className="text-app-text-muted block">Prêts Réparothon</span>
                  <strong className="text-base font-display text-app-text">{summary.readyForReparothonCount}</strong>
                </div>
              </div>
            </div>
          </div>

              {historyStats && (
                <div className="px-3 py-2 rounded-xl bg-app-primary-soft border border-app-primary-soft-border flex flex-wrap items-center justify-between gap-2 text-xs text-app-primary-ink tabular-nums">
                  <span className="font-bold inline-flex items-center gap-1.5">
                    <Globe size={14} aria-hidden="true" />
                    <span>Cumul historique Insertech × Restarters (#{historyStats.groupId})</span>
                  </span>
                  <span>
                    {historyStats.fixedDevices + summary.savedDevices} appareils réparés •{' '}
                    {historyStats.co2TotalKg + summary.co2eAvoidedKg} kg CO2e évités
                  </span>
                </div>
              )}
            </div>
        )}

        {/* Gros boutons d'export */}
        <div className="space-y-2.5 pt-3 border-t border-app-card-border">
          <Button
            variant="primary"
            size="lg"
            onClick={() => handleDownload('xlsx')}
            disabled={exportingFormat !== null}
            className="w-full"
          >
            <FileSpreadsheet size={20} />
            <span>Rapport Excel complet (.xlsx — 3 onglets)</span>
          </Button>

          <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-app-text">Export Odoo 17 (2 fichiers compatibles mise à jour)</p>
                <p className="text-micro text-app-text-muted">
                  Événement (12 col. + id, étiquettes sur 1 ligne) et Participants (8 col. avec IDs externes).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-export-odoo-xlsx"
                onClick={() => void handleExportOdoo('xlsx')}
                disabled={exportingFormat !== null}
              >
                <FileSpreadsheet size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Événements Odoo (.xlsx)</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-export-odoo-csv"
                onClick={() => void handleExportOdoo('csv')}
                disabled={exportingFormat !== null}
              >
                <Download size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Événements Odoo (.csv)</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-export-odoo-registrations-xlsx"
                onClick={() => void handleExportOdooRegistrations('xlsx')}
                disabled={exportingFormat !== null}
              >
                <Users size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Participants Odoo (.xlsx)</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-export-odoo-registrations-csv"
                onClick={() => void handleExportOdooRegistrations('csv')}
                disabled={exportingFormat !== null}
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

          {supportsRestarters && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="md"
                data-testid="btn-open-restarters-publish"
                onClick={() => setShowPublishModal(true)}
                className="flex-1 min-w-48"
              >
                <Globe size={15} className="text-app-primary-ink" />
                <span>Publier sur Restarters.net</span>
                {linkedRestartersId && (
                  <Badge tone="success">Lié #{linkedRestartersId}</Badge>
                )}
              </Button>
              <Button
                variant="secondary"
                size="md"
                data-testid="btn-export-ords-csv"
                onClick={() => handleDownload('ords_csv')}
                disabled={exportingFormat !== null}
              >
                <Download size={14} className="text-app-primary-ink" />
                <span>ORDS v0.3 (CSV)</span>
              </Button>
              <Button
                variant="secondary"
                size="md"
                data-testid="btn-export-ords-json"
                onClick={() => handleDownload('ords_json')}
                disabled={exportingFormat !== null}
              >
                <Download size={14} className="text-app-primary-ink" />
                <span>ORDS v0.3 (JSON)</span>
              </Button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleDownload('md')}
              disabled={exportingFormat !== null}
            >
              <FileText size={14} className="text-app-primary-ink" />
              <span>Markdown</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleDownload('tex')}
              disabled={exportingFormat !== null}
            >
              <FileCode2 size={14} className="text-app-primary-ink" />
              <span>LaTeX</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleDownload('csv')}
              disabled={exportingFormat !== null}
            >
              <Download size={14} className="text-app-primary-ink" />
              <span>CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleDownload('json')}
              disabled={exportingFormat !== null}
            >
              <Download size={14} className="text-app-primary-ink" />
              <span>JSON</span>
            </Button>
          </div>

          <Button
            variant="subtle"
            size="md"
            onClick={handleConsolidated}
            disabled={exportingFormat !== null}
            className="w-full text-app-primary-ink"
          >
            <Layers size={15} />
            <span>Exporter le bilan consolidé multi-événements (.xlsx)</span>
          </Button>
        </div>
      </div>
    </Modal>

    <RestartersPublishModal
      isOpen={showPublishModal}
      onClose={() => setShowPublishModal(false)}
      event={event}
    />
  </>
  );
}
