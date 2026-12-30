import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  Send,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import type { EventSettings, RepairBarrier, RestartersUpcomingEvent } from '../../types';
import { db } from '../../db';
import {
  FIXOMETER_CATEGORY_OPTIONS,
  buildPreparedRestartersItems,
  fetchRestartersGroupEvents,
  getRestartersGroupId,
  hasRestartersApiToken,
  isRestartersWriteRelayAvailable,
  publishEventToRestarters,
  type PreparedRestartersDevice,
  type RestartersPublishSummary,
  type RestartersStatus
} from '../../services/restartersService';
import { REPAIR_BARRIER_OPTIONS } from '../../utils/repairLexicon';
import { saveFile } from '../../utils/saveFile';
import Badge from './Badge';
import Button from './Button';
import Card from './Card';
import Modal from './Modal';
import ScrollZone from './ScrollZone';
import { showToast } from './Toast';
import { fieldInputClass, fieldLabelClass } from './TextField';

export interface RestartersPublishPanelProps {
  event: EventSettings;
  onClose?: () => void;
  onPublished?: () => void;
  /** Réservé au wrapper Modal temporaire pour éviter un double cadre. */
  embeddedInModal?: boolean;
}

interface RestartersPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventSettings;
  onPublished?: () => void;
}

export function RestartersPublishPanel({
  event,
  onClose,
  onPublished,
  embeddedInModal = false
}: RestartersPublishPanelProps) {
  const [groupId] = useState(() => getRestartersGroupId());
  const [structuredOnly, setStructuredOnly] = useState(false);
  const [items, setItems] = useState<PreparedRestartersDevice[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  const existingLinkedId =
    typeof event.extraData?.restartersEventId === 'number' && event.extraData.restartersEventId > 0
      ? event.extraData.restartersEventId
      : null;

  const [targetMode, setTargetMode] = useState<'create' | 'existing'>(() =>
    existingLinkedId ? 'existing' : 'create'
  );
  const [manualEventId, setManualEventId] = useState(() =>
    existingLinkedId ? String(existingLinkedId) : ''
  );
  const [groupEvents, setGroupEvents] = useState<RestartersUpcomingEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [startTime, setStartTime] = useState('13:00');
  const [endTime, setEndTime] = useState('16:00');

  const [submitting, setSubmitting] = useState<'dry_run' | 'live' | null>(null);
  const [resultSummary, setResultSummary] = useState<RestartersPublishSummary | null>(null);

  const hasToken = hasRestartersApiToken();
  const relayOk = isRestartersWriteRelayAvailable();

  useEffect(() => {
    setTargetMode(existingLinkedId ? 'existing' : 'create');
    setManualEventId(existingLinkedId ? String(existingLinkedId) : '');
    setResultSummary(null);
  }, [event.id, existingLinkedId]);

  useEffect(() => {
    let cancelled = false;
    setResultSummary(null);
    setLoadingTickets(true);
    db.tickets
      .where('eventId')
      .equals(event.id)
      .toArray()
      .then((tickets) => {
        if (cancelled) return;
        const sorted = [...tickets].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        setItems(buildPreparedRestartersItems(event, sorted, structuredOnly));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTickets(false);
      });
    return () => {
      cancelled = true;
    };
  }, [event, structuredOnly]);

  useEffect(() => {
    let cancelled = false;
    setLoadingEvents(true);
    fetchRestartersGroupEvents(groupId)
      .then((list) => {
        if (!cancelled) setGroupEvents(list.slice(0, 25));
      })
      .catch(() => {
        if (!cancelled) setGroupEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const includedCount = useMemo(() => items.filter((i) => i.include).length, [items]);
  const redactedCount = useMemo(() => items.filter((i) => i.hadRedactions).length, [items]);

  const updateItem = (ticketId: string, patch: Partial<PreparedRestartersDevice>) => {
    setItems((prev) =>
      prev.map((it) => (it.ticketId === ticketId ? { ...it, ...patch } : it))
    );
  };

  const handleRun = async (mode: 'dry_run' | 'live') => {
    if (includedCount === 0) {
      showToast('Sélectionnez au moins un appareil terminé à inclure.', 'warning');
      return;
    }
    const parsedTargetId =
      targetMode === 'existing' ? parseInt(manualEventId.trim(), 10) : null;
    if (targetMode === 'existing' && (!Number.isFinite(parsedTargetId) || (parsedTargetId ?? 0) <= 0)) {
      showToast('Indiquez un ID d’événement Restarters valide.', 'warning');
      return;
    }

    setSubmitting(mode);
    try {
      const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(event.date)
        ? event.date
        : new Date().toISOString().slice(0, 10);
      const summary = await publishEventToRestarters(event, items, {
        mode,
        targetRestartersEventId: targetMode === 'existing' ? parsedTargetId : null,
        groupId,
        eventStartIso: `${isoDate}T${startTime}:00-05:00`,
        eventEndIso: `${isoDate}T${endTime}:00-05:00`
      });
      setResultSummary(summary);
      if (mode === 'dry_run') {
        showToast(
          `Simulation réussie : ${summary.createdCount} à créer, ${summary.updatedCount} à mettre à jour.`,
          'success'
        );
      } else if (summary.ok) {
        showToast(
          `Publication réussie sur Restarters.net (${summary.createdCount} créés, ${summary.updatedCount} mis à jour).`,
          'success'
        );
        onPublished?.();
      } else {
        showToast(
          `Publication partielle ou en erreur (${summary.errorCount} erreur(s)).`,
          'warning'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur inattendue';
      showToast(`Erreur lors de l'opération : ${msg}`, 'error');
    } finally {
      setSubmitting(null);
    }
  };

  const handleDownloadPreview = async () => {
    if (!resultSummary) return;
    const blob = new Blob([JSON.stringify(resultSummary.payloadPreview, null, 2)], {
      type: 'application/json'
    });
    await saveFile(`restarters_apercu_${event.date}.json`, blob);
    showToast('Aperçu JSON téléchargé.', 'success');
  };

  const liveDisabledReason = !hasToken
    ? 'Configurez votre jeton API Restarters pour publier en direct. La simulation fonctionne sans jeton.'
    : !relayOk
      ? "Ouvrez l'application via le lanceur PC (.exe) pour relayer la publication authentifiée."
      : 'Publier les appareils sélectionnés sur Restarters.net';

  const content = (
    <div className="@container space-y-4">
      {!embeddedInModal && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-app-card-border">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
              <Globe size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span>Publier sur Restarters.net</span>
            </h3>
            <Badge
              tone={hasToken && relayOk ? 'success' : 'info'}
              title={liveDisabledReason}
            >
              {hasToken ? (relayOk ? 'Prêt' : 'Relais PC requis') : 'Simulation'}
            </Badge>
          </div>
          {onClose && (
            <Button variant="subtle" size="sm" onClick={onClose}>
              <X size={14} aria-hidden="true" />
              <span>Fermer</span>
            </Button>
          )}
        </div>
      )}

      {/* Bandeau Loi 25 compact */}
      <div
        className="px-3 py-2 rounded-xl bg-app-primary-soft border border-app-primary-soft-border flex flex-wrap items-center justify-between gap-2"
        title={`Zéro nom, courriel, téléphone ou code postal n’est transmis. Seuls les détails techniques anonymisés sont envoyés au groupe #${groupId}.`}
      >
        <span className="inline-flex items-center gap-2 text-xs font-bold text-app-primary-ink">
          <ShieldCheck size={15} className="shrink-0" aria-hidden="true" />
          <span>Anonymisation Loi 25 active · Groupe #{groupId}</span>
        </span>
        {redactedCount > 0 && (
          <Badge tone="warning">
            <AlertTriangle size={12} aria-hidden="true" />
            <span>{redactedCount} texte(s) masqué(s) auto</span>
          </Badge>
        )}
      </div>

      {/* Cible événement + options */}
      <div className="grid grid-cols-1 @md:grid-cols-2 gap-3 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
        <div className="space-y-2">
          <span className={fieldLabelClass}>Événement cible</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTargetMode('create')}
              className={`min-h-10 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                targetMode === 'create'
                  ? 'bg-primary text-secondary border-primary'
                  : 'bg-app-card text-app-text border-app-card-border'
              }`}
            >
              Créer (#{groupId})
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('existing')}
              className={`min-h-10 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                targetMode === 'existing'
                  ? 'bg-primary text-secondary border-primary'
                  : 'bg-app-card text-app-text border-app-card-border'
              }`}
            >
              Lier existant
            </button>
          </div>
        </div>

        {targetMode === 'create' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="restarters-start-time" className={fieldLabelClass}>
                Début ({event.date})
              </label>
              <input
                id="restarters-start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={fieldInputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="restarters-end-time" className={fieldLabelClass}>
                Fin
              </label>
              <input
                id="restarters-end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={fieldInputClass}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label htmlFor="restarters-existing-event-select" className={fieldLabelClass}>
              ID ou événement (#{groupId})
            </label>
            <div className="flex gap-2">
              {groupEvents.length > 0 && (
                <select
                  id="restarters-existing-event-select"
                  value={manualEventId}
                  onChange={(e) => setManualEventId(e.target.value)}
                  className={`${fieldInputClass} flex-1 min-w-0`}
                >
                  <option value="">
                    {loadingEvents ? 'Chargement…' : 'Choisir un événement…'}
                  </option>
                  {groupEvents.map((ev) => (
                    <option key={ev.id} value={String(ev.id)}>
                      #{ev.id} • {ev.start.slice(0, 10)} — {ev.title}
                    </option>
                  ))}
                </select>
              )}
              <input
                aria-label="ID événement Restarters manuel"
                type="number"
                min={1}
                placeholder="ID #"
                value={manualEventId}
                onChange={(e) => setManualEventId(e.target.value)}
                className={`${fieldInputClass} w-28`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Option données structurées uniquement */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label
          className="inline-flex items-center gap-2 cursor-pointer font-semibold text-app-text"
          title="Omet les remarques libres saisies par les réparateurs pour ne transmettre que les champs structurés"
        >
          <input
            type="checkbox"
            checked={structuredOnly}
            onChange={(e) => setStructuredOnly(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          <span>Données structurées uniquement</span>
        </label>
        <span className="text-app-text-muted tabular-nums">
          {includedCount} / {items.length} appareil(s) inclus
        </span>
      </div>

      {/* Liste éditable des appareils */}
      {loadingTickets ? (
        <p className="py-6 text-center text-xs text-app-text-muted">Chargement des appareils…</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-xs text-app-text-muted">
          Aucun appareil terminé à publier pour cet événement.
        </p>
      ) : (
        <ScrollZone className="max-h-72 space-y-2 pr-1">
          {items.map((item) => (
            <div
              key={item.ticketId}
              data-testid={`restarters-review-row-${item.ticketId}`}
              className={`p-3 rounded-xl border space-y-2 ${
                item.include
                  ? 'bg-app-card border-app-card-border'
                  : 'bg-app-surface-subtle border-app-card-border opacity-60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-app-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.include}
                    onChange={(e) => updateItem(item.ticketId, { include: e.target.checked })}
                    className="w-4 h-4 accent-primary"
                  />
                  <span>{item.model || item.itemType}</span>
                  {item.brand && <span className="text-app-text-muted">({item.brand})</span>}
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {item.hadRedactions && (
                    <Badge tone="warning">Donnée perso masquée</Badge>
                  )}
                  {item.existingDeviceId ? (
                    <Badge tone="info">Déjà publié #{item.existingDeviceId}</Badge>
                  ) : (
                    <Badge tone="success">Nouveau</Badge>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 @md:grid-cols-3 gap-2">
                <div>
                  <label className="text-micro text-app-text-muted block mb-0.5">
                    Catégorie Fixometer
                  </label>
                  <select
                    aria-label="Catégorie Fixometer"
                    value={item.category}
                    onChange={(e) => {
                      const id = parseInt(e.target.value, 10);
                      const found = FIXOMETER_CATEGORY_OPTIONS.find((c) => c.id === id);
                      if (found) {
                        updateItem(item.ticketId, {
                          category: found.id,
                          categoryLabel: found.label,
                          itemType: found.itemType
                        });
                      }
                    }}
                    className={fieldInputClass}
                  >
                    {FIXOMETER_CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.itemType} ({c.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-micro text-app-text-muted block mb-0.5">
                    Statut Restarters
                  </label>
                  <select
                    aria-label="Statut Restarters"
                    value={item.repairStatus}
                    onChange={(e) =>
                      updateItem(item.ticketId, {
                        repairStatus: e.target.value as RestartersStatus
                      })
                    }
                    className={fieldInputClass}
                  >
                    <option value="Fixed">Fixed (Réparé)</option>
                    <option value="Repairable">Repairable (Réparable)</option>
                    <option value="End of life">End of life (Irréparable)</option>
                  </select>
                </div>

                {item.repairStatus === 'End of life' ? (
                  <div>
                    <label className="text-micro text-app-text-muted block mb-0.5">
                      Obstacle ORDS
                    </label>
                    <select
                      aria-label="Obstacle ORDS"
                      value={item.barrier}
                      onChange={(e) =>
                        updateItem(item.ticketId, {
                          barrier: e.target.value as RepairBarrier | ''
                        })
                      }
                      className={fieldInputClass}
                    >
                      <option value="">Non précisé</option>
                      {REPAIR_BARRIER_OPTIONS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="text-micro text-app-text-muted block mb-0.5">
                      Âge estimé (ans)
                    </label>
                    <input
                      aria-label="Âge estimé (ans)"
                      type="number"
                      min={0}
                      step={0.5}
                      value={item.ageYears ?? ''}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        updateItem(item.ticketId, {
                          ageYears: Number.isFinite(v) && v >= 0 ? v : null
                        });
                      }}
                      placeholder="Optionnel"
                      className={fieldInputClass}
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 @md:grid-cols-2 gap-2">
                <div>
                  <label className="text-micro text-app-text-muted block mb-0.5">
                    Problème anonymisé
                  </label>
                  <input
                    aria-label="Problème anonymisé"
                    type="text"
                    value={item.problem}
                    onChange={(e) => updateItem(item.ticketId, { problem: e.target.value })}
                    className={fieldInputClass}
                  />
                </div>
                <div>
                  <label className="text-micro text-app-text-muted block mb-0.5">
                    Notes techniques (optionnel)
                  </label>
                  <input
                    aria-label="Notes techniques"
                    type="text"
                    value={item.notes}
                    onChange={(e) => updateItem(item.ticketId, { notes: e.target.value })}
                    className={fieldInputClass}
                  />
                </div>
              </div>
            </div>
          ))}
        </ScrollZone>
      )}

      {/* Résultat Simulation / Envoi */}
      {resultSummary && (
        <div
          data-testid="restarters-publish-result"
          className={`p-3 rounded-xl border text-xs space-y-1.5 ${
            resultSummary.ok
              ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
              : 'bg-warning-soft border-warning-border text-warning'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>
              {resultSummary.mode === 'dry_run'
                ? 'Résultat de la simulation (aucun envoi réseau effectué)'
                : 'Résultat de la publication Restarters.net'}
              {' — '}
              {resultSummary.createdCount} à créer / créé(s), {resultSummary.updatedCount} à mettre à jour, {resultSummary.skippedCount} exclu(s)
              {resultSummary.errorCount > 0 ? `, ${resultSummary.errorCount} erreur(s)` : ''}
            </span>
          </div>
          {resultSummary.warnings.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5">
              {resultSummary.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Pied d'actions */}
      <div className="pt-3 border-t border-app-card-border flex flex-wrap items-center justify-between gap-2">
        {onClose ? (
          <Button variant="subtle" size="md" onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {resultSummary && (
            <Button variant="secondary" size="md" onClick={() => void handleDownloadPreview()}>
              <Download size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Télécharger aperçu (.json)</span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="md"
            data-testid="btn-restarters-dry-run"
            title="Vérifie l’anonymisation et génère l’aperçu sans envoyer de requête à Restarters.net"
            onClick={() => void handleRun('dry_run')}
            disabled={submitting !== null || loadingTickets || items.length === 0}
          >
            <Sparkles size={15} className="text-app-primary-ink" aria-hidden="true" />
            <span>{submitting === 'dry_run' ? 'Simulation…' : 'Simuler / Aperçu à blanc'}</span>
          </Button>
          <Button
            variant="primary"
            size="md"
            data-testid="btn-restarters-publish-live"
            title={liveDisabledReason}
            onClick={() => void handleRun('live')}
            disabled={submitting !== null || !hasToken || !relayOk || items.length === 0}
          >
            <Send size={15} aria-hidden="true" />
            <span>{submitting === 'live' ? 'Envoi…' : 'Publier sur Restarters.net'}</span>
          </Button>
        </div>
      </div>
    </div>
  );

  if (embeddedInModal) return content;

  return <Card padding="md">{content}</Card>;
}

export default function RestartersPublishModal({
  isOpen,
  onClose,
  event,
  onPublished
}: RestartersPublishModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Publier sur Restarters.net"
      icon={Globe}
      maxWidth="max-w-4xl"
    >
      {isOpen && (
        <RestartersPublishPanel
          event={event}
          onClose={onClose}
          onPublished={onPublished}
          embeddedInModal
        />
      )}
    </Modal>
  );
}
