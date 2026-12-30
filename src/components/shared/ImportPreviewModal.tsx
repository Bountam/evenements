import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  GitMerge,
  Info,
  PlusCircle,
  Users
} from 'lucide-react';
import type { EventSettings, EventType } from '../../types';
import { EVENT_TYPE_LABELS } from '../../utils/eventLabels';
import {
  commitImportCandidates,
  type ImportCommitResult,
  type ImportEventCandidate,
  type ImportPreviewBundle,
  type ImportSourceFormat
} from '../../utils/universalImport';
import Modal from './Modal';
import Card from './Card';
import Button from './Button';
import Badge from './Badge';
import ScrollZone from './ScrollZone';
import { fieldInputClass, fieldLabelClass } from './TextField';

export interface ImportPreviewPanelProps {
  bundle: ImportPreviewBundle;
  existingEvents: EventSettings[];
  onCancel: () => void;
  onCommitted: (result: ImportCommitResult) => void | Promise<void>;
  /** Réservé au wrapper Modal temporaire pour éviter un double cadre. */
  embeddedInModal?: boolean;
}

interface ImportPreviewModalProps {
  bundle: ImportPreviewBundle | null;
  existingEvents: EventSettings[];
  onClose: () => void;
  onCommitted: (result: ImportCommitResult) => void | Promise<void>;
}

const FORMAT_LABELS: Record<ImportSourceFormat, string> = {
  odoo_event_xlsx: 'Odoo Événements (event.event)',
  odoo_event_csv: 'Odoo Événements (event.event)',
  odoo_registration_xlsx: 'Odoo Participants (event.registration)',
  odoo_registration_csv: 'Odoo Participants (event.registration)',
  json_single: 'Sauvegarde JSON',
  json_multi: 'Sauvegarde JSON multi-événements',
  spreadsheet_generic: 'Tableur Excel / CSV',
  markdown: 'Rapport Markdown',
  latex: 'Rapport LaTeX'
};

const ALL_EVENT_TYPES: EventType[] = [
  'reparothon',
  'formation_reparothon',
  'fresque_numerique',
  'prolonger_vie_ordi',
  'kiosque_concours',
  'install_fest_linux',
  'conference_pollution',
  'communaute_pratique'
];

export function ImportPreviewPanel({
  bundle,
  existingEvents,
  onCancel,
  onCommitted,
  embeddedInModal = false
}: ImportPreviewPanelProps) {
  const [candidates, setCandidates] = useState<ImportEventCandidate[]>([]);
  const [expandedIssues, setExpandedIssues] = useState<Record<string, boolean>>({});
  const [isCommitting, setIsCommitting] = useState(false);

  useEffect(() => {
    setCandidates(bundle.candidates.map((c) => ({ ...c })));
    setExpandedIssues({});
    setIsCommitting(false);
  }, [bundle]);

  const updateCandidate = (key: string, patch: Partial<ImportEventCandidate>) => {
    setCandidates((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  };

  const selectedCandidates = candidates.filter((c) => c.selected);
  const totalSelectedRecords = selectedCandidates.reduce(
    (sum, c) => sum + c.activeCount + (c.includeCancelled ? c.cancelledCount : 0),
    0
  );
  const canCommit = !bundle.globalError && selectedCandidates.length > 0 && !isCommitting;

  const handleConfirm = async () => {
    if (!canCommit) return;
    setIsCommitting(true);
    try {
      const result = await commitImportCandidates(candidates);
      await onCommitted(result);
    } finally {
      setIsCommitting(false);
    }
  };

  const isMulti = candidates.length > 1;
  const hasAnyMatch = candidates.some((c) => Boolean(c.matchedEventId));

  const setAllMode = (mode: 'create' | 'merge') => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (mode === 'create') return { ...c, mode: 'create' };
        if (c.matchedEventId) return { ...c, mode: 'merge' };
        return c;
      })
    );
  };

  const content = (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-app-card-border">
        <div className="min-w-0 space-y-0.5">
          {!embeddedInModal && (
            <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span>Aperçu avant importation</span>
            </h3>
          )}
          <p className="text-xs font-semibold text-app-text-muted break-words">{bundle.fileName}</p>
        </div>
        <Badge tone="primary" data-testid="import-format-badge">
          {FORMAT_LABELS[bundle.format]}
        </Badge>
      </div>

      {isMulti && !bundle.globalError && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border">
          <span className="text-xs font-semibold text-app-text">
            {candidates.length} événements détectés dans ce fichier
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              data-testid="btn-all-create-mode"
              onClick={() => setAllMode('create')}
            >
              <PlusCircle size={13} className="text-app-primary-ink" aria-hidden="true" />
              <span>Tout créer en nouveaux</span>
            </Button>
            {hasAnyMatch && (
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-all-merge-mode"
                onClick={() => setAllMode('merge')}
              >
                <GitMerge size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Fusionner les correspondances</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {bundle.globalError ? (
        <div className="p-4 rounded-xl bg-danger-soft border border-danger-border flex items-start gap-3">
          <AlertCircle size={18} className="text-danger shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-app-text">Lecture du fichier impossible</p>
            <p className="text-xs text-app-text-muted">{bundle.globalError}</p>
          </div>
        </div>
      ) : (
        <ScrollZone className="max-h-[55dvh] pr-1 space-y-3">
          {candidates.map((cand) => {
            const warningCount = cand.issues.filter((i) => i.severity === 'warning' || i.severity === 'error').length;
            const infoCount = cand.issues.filter((i) => i.severity === 'info').length;
            const isIssuesOpen = Boolean(expandedIssues[cand.key]);
            const isRegOnly = Boolean(cand.odooBlock?.isRegistrationOnly);
            const targetEventLabel =
              cand.mode === 'merge' && cand.matchedEventId
                ? existingEvents.find((ev) => ev.id === cand.matchedEventId)?.name || cand.matchedEventName
                : null;

            return (
              <div
                key={cand.key}
                data-testid={`import-candidate-${cand.key}`}
                className={`p-3.5 sm:p-4 rounded-xl border space-y-3 ${
                  cand.selected
                    ? 'bg-app-surface-subtle border-app-card-border'
                    : 'bg-app-card border-app-card-border opacity-60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isMulti && (
                      <input
                        type="checkbox"
                        checked={cand.selected}
                        onChange={(e) => updateCandidate(cand.key, { selected: e.target.checked })}
                        aria-label={`Inclure ${cand.name}`}
                        className="w-4 h-4 accent-primary cursor-pointer shrink-0"
                      />
                    )}
                    <span className="font-display font-bold text-sm text-app-text text-balance">
                      {targetEventLabel && isRegOnly ? `Cible : ${targetEventLabel}` : cand.name}
                    </span>
                    {cand.odooBlock?.odooEventExternalId && (
                      <Badge tone="neutral">{cand.odooBlock.odooEventExternalId}</Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="success">
                      <Users size={12} aria-hidden="true" />
                      <span>{cand.activeCount} actif{cand.activeCount > 1 ? 's' : ''}</span>
                    </Badge>
                    {cand.volunteerCount > 0 && (
                      <Badge tone="info">
                        <span>{cand.volunteerCount} bénévole{cand.volunteerCount > 1 ? 's' : ''}</span>
                      </Badge>
                    )}
                    {cand.cancelledCount > 0 && (
                      <Badge tone="neutral">
                        <span>{cand.cancelledCount} annulé{cand.cancelledCount > 1 ? 's' : ''}</span>
                      </Badge>
                    )}
                    {cand.duplicatesMerged > 0 && (
                      <Badge tone="warning">
                        <span>{cand.duplicatesMerged} doublon{cand.duplicatesMerged > 1 ? 's' : ''} fusionné{cand.duplicatesMerged > 1 ? 's' : ''}</span>
                      </Badge>
                    )}
                  </div>
                </div>

                {cand.selected && (
                  <>
                    <div className="p-3 rounded-lg bg-app-card border border-app-card-border space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCandidate(cand.key, { mode: 'create' })}
                          className={`min-h-9 px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            cand.mode === 'create'
                              ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                              : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                          }`}
                        >
                          <PlusCircle size={13} aria-hidden="true" />
                          <span>Créer un nouvel événement</span>
                        </button>

                        {existingEvents.length > 0 && (
                          <button
                            type="button"
                            data-testid={`btn-merge-mode-${cand.key}`}
                            onClick={() =>
                              updateCandidate(cand.key, {
                                mode: 'merge',
                                matchedEventId: cand.matchedEventId || existingEvents[0].id,
                                matchedEventName: cand.matchedEventName || existingEvents[0].name
                              })
                            }
                            className={`min-h-9 px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              cand.mode === 'merge'
                                ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                                : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                            }`}
                          >
                            <GitMerge size={13} aria-hidden="true" />
                            <span>Fusionner dans un événement existant</span>
                          </button>
                        )}
                      </div>

                      {cand.mode === 'merge' && existingEvents.length > 0 && (
                        <div className="space-y-1">
                          <label
                            htmlFor={`merge-target-${cand.key}`}
                            className={fieldLabelClass}
                            title="Ajoute les nouveaux inscrits sans écraser les données déjà saisies sur le terrain"
                          >
                            Événement cible
                          </label>
                          <select
                            id={`merge-target-${cand.key}`}
                            value={cand.matchedEventId || existingEvents[0].id}
                            onChange={(e) => {
                              const target = existingEvents.find((ev) => ev.id === e.target.value);
                              updateCandidate(cand.key, {
                                matchedEventId: e.target.value,
                                matchedEventName: target?.name ?? null
                              });
                            }}
                            className={fieldInputClass}
                          >
                            {existingEvents.map((ev) => (
                              <option key={ev.id} value={ev.id}>
                                {ev.name} ({ev.date})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {!(isRegOnly && cand.mode === 'merge') && (
                      <div className="grid grid-cols-1 @md:grid-cols-2 gap-2.5">
                        <div className="@md:col-span-2">
                          <label htmlFor={`imp-name-${cand.key}`} className={fieldLabelClass}>
                            Nom de l'événement
                          </label>
                          <input
                            id={`imp-name-${cand.key}`}
                            type="text"
                            value={cand.name}
                            onChange={(e) => updateCandidate(cand.key, { name: e.target.value })}
                            className={fieldInputClass}
                          />
                        </div>

                        <div>
                          <label htmlFor={`imp-type-${cand.key}`} className={fieldLabelClass}>
                            Type d'activité
                          </label>
                          <select
                            id={`imp-type-${cand.key}`}
                            value={cand.type}
                            disabled={cand.mode === 'merge'}
                            onChange={(e) => updateCandidate(cand.key, { type: e.target.value as EventType })}
                            className={fieldInputClass}
                          >
                            {ALL_EVENT_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {EVENT_TYPE_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor={`imp-date-${cand.key}`} className={fieldLabelClass}>
                            Date
                          </label>
                          <input
                            id={`imp-date-${cand.key}`}
                            type="date"
                            value={cand.date}
                            onChange={(e) => updateCandidate(cand.key, { date: e.target.value })}
                            className={fieldInputClass}
                          />
                        </div>

                        <div className="@md:col-span-2">
                          <label htmlFor={`imp-loc-${cand.key}`} className={fieldLabelClass}>
                            Lieu
                          </label>
                          <input
                            id={`imp-loc-${cand.key}`}
                            type="text"
                            value={cand.location}
                            onChange={(e) => updateCandidate(cand.key, { location: e.target.value })}
                            className={fieldInputClass}
                          />
                        </div>
                      </div>
                    )}

                    {cand.cancelledCount > 0 && (
                      <label
                        className="flex items-center gap-2 text-xs text-app-text cursor-pointer pt-1"
                        title="Les inscriptions au statut Annulé dans Odoo sont ignorées par défaut"
                      >
                        <input
                          type="checkbox"
                          checked={cand.includeCancelled}
                          onChange={(e) => updateCandidate(cand.key, { includeCancelled: e.target.checked })}
                          className="w-4 h-4 accent-primary cursor-pointer"
                        />
                        <span>
                          Inclure les {cand.cancelledCount} inscription{cand.cancelledCount > 1 ? 's' : ''} annulée{cand.cancelledCount > 1 ? 's' : ''}
                        </span>
                      </label>
                    )}

                    {cand.issues.length > 0 ? (
                      <div className="rounded-lg border border-app-card-border bg-app-card overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIssues((prev) => ({ ...prev, [cand.key]: !prev[cand.key] }))
                          }
                          className="w-full min-h-10 px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-app-text cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            <AlertTriangle
                              size={14}
                              className={warningCount > 0 ? 'text-warning' : 'text-info'}
                              aria-hidden="true"
                            />
                            <span>
                              {warningCount > 0
                                ? `${warningCount} ajustement${warningCount > 1 ? 's' : ''} automatique${warningCount > 1 ? 's' : ''}`
                                : `${infoCount} note${infoCount > 1 ? 's' : ''} de déduplication`}
                              {' '}— prêt
                            </span>
                          </span>
                          <ChevronDown
                            size={15}
                            className={isIssuesOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
                            aria-hidden="true"
                          />
                        </button>

                        {isIssuesOpen && (
                          <div className="px-3 pb-3 space-y-1.5 border-t border-app-card-border pt-2">
                            {cand.issues.map((issue, idx) => (
                              <div
                                key={idx}
                                className={`p-2.5 rounded-md border flex items-start gap-2 text-xs ${
                                  issue.severity === 'warning'
                                    ? 'bg-warning-soft border-warning-border'
                                    : 'bg-app-surface-subtle border-app-card-border'
                                }`}
                              >
                                {issue.severity === 'warning' ? (
                                  <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
                                ) : (
                                  <Info size={14} className="text-info shrink-0 mt-0.5" aria-hidden="true" />
                                )}
                                <div className="min-w-0">
                                  <p className="text-app-text font-medium">
                                    <span className="font-bold tabular-nums mr-1.5">Ligne {issue.row}</span>
                                    {issue.message}
                                  </p>
                                  <p className="text-micro text-app-text-muted">{issue.actionTaken}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-lg bg-success-soft border border-success-border flex items-center gap-2 text-xs text-app-text">
                        <CheckCircle2 size={14} className="text-success shrink-0" aria-hidden="true" />
                        <span>Aucune anomalie détectée : prêt à importer.</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </ScrollZone>
      )}

      <div className="pt-3 border-t border-app-card-border flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" size="md" onClick={onCancel} disabled={isCommitting}>
          Annuler
        </Button>
        {bundle.globalError ? (
          <span className="text-xs font-bold text-danger">Importation impossible</span>
        ) : (
          <Button
            variant="primary"
            size="md"
            data-testid="btn-confirm-unified-import"
            disabled={!canCommit}
            onClick={() => void handleConfirm()}
          >
            <Check size={15} aria-hidden="true" />
            <span>
              {isCommitting
                ? 'Importation en cours…'
                : `Importer ${selectedCandidates.length} événement${selectedCandidates.length > 1 ? 's' : ''} (${totalSelectedRecords} fiche${totalSelectedRecords > 1 ? 's' : ''})`}
            </span>
          </Button>
        )}
      </div>
    </div>
  );

  if (embeddedInModal) return content;

  return (
    <Card padding="md" variant="highlight">
      {content}
    </Card>
  );
}

export default function ImportPreviewModal({
  bundle,
  existingEvents,
  onClose,
  onCommitted
}: ImportPreviewModalProps) {
  if (!bundle) return null;

  return (
    <Modal
      isOpen={Boolean(bundle)}
      onClose={onClose}
      title="Aperçu avant importation"
      icon={FileSpreadsheet}
      maxWidth="max-w-3xl"
    >
      <ImportPreviewPanel
        bundle={bundle}
        existingEvents={existingEvents}
        onCancel={onClose}
        onCommitted={onCommitted}
        embeddedInModal
      />
    </Modal>
  );
}
