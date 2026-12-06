import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  Send,
  ShieldCheck,
  Sparkles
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
import Modal from './Modal';
import ScrollZone from './ScrollZone';
import { showToast } from './Toast';
import { fieldInputClass, fieldLabelClass } from './TextField';

interface RestartersPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventSettings;
  onPublished?: () => void;
}

export default function RestartersPublishModal({
  isOpen,
  onClose,
  event,
  onPublished
}: RestartersPublishModalProps) {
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
    if (!isOpen) return;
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
  }, [isOpen, event.id, structuredOnly]);

  useEffect(() => {
    if (!isOpen) return;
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
  }, [isOpen, groupId]);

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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Publier sur Restarters.net"
      icon={Globe}
      maxWidth="max-w-4xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <Button variant="subtle" size="md" onClick={onClose}>
            Fermer
          </Button>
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
              onClick={() => void handleRun('live')}
              disabled={submitting !== null || !hasToken || !relayOk || items.length === 0}
            >
              <Send size={15} aria-hidden="true" />
              <span>{submitting === 'live' ? 'Envoi…' : 'Publier sur Restarters.net'}</span>
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Bandeau Loi 25 */}
        <div className="p-3 rounded-xl bg-app-primary-soft border border-app-primary-soft-border flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 text-xs text-app-primary-ink">
            <ShieldCheck size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong className="block">Anonymisation Loi 25 active</strong>
              <span>
                Zéro nom, courriel, téléphone ou code postal n’est transmis. Seuls les détails techniques anonymisés sont envoyés au groupe #{groupId}.
              </span>
            </div>
          </div>
          {redactedCount > 0 && (
            <Badge tone="warning">
              <AlertTriangle size={12} aria-hidden="true" />
              <span>{redactedCount} texte(s) masqué(s) auto</span>
            </Badge>
          )}
        </div>

        {/* Cible événement + options */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
          <div className="space-y-2">
            <span className={fieldLabelClass}>Événement cible sur Restarters.net</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTargetMode('create')}
                className={`min-h-10 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  targetMode === 'create'
                    ? 'bg-primary text-secondary border-primary'
                    : 'bg-app-card text-app-text border-app-card-border'
                }`}
              >
                Créer un nouvel événement (#{groupId})
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('existing')}
                className={`min-h-10 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  targetMode === 'existing'
                    ? 'bg-primary text-secondary border-primary'
                    : 'bg-app-card text-app-text border-app-card-border'
                }`}
              >
                Lier à un événement existant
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
                ID ou événement du groupe #{groupId}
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

        {/* Option données structurées uniquement + statut jeton */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-app-text">
            <input
              type="checkbox"
              checked={structuredOnly}
              onChange={(e) => setStructuredOnly(e.target.checked)}
              className="w-4 h-4 accent-primary"
            />
            <span>Envoyer uniquement les données structurées (sans remarques libres)</span>
          </label>
          <span className="text-app-text-muted tabular-nums">
            {includedCount} / {items.length} appareil(s) inclus
          </span>
        </div>

        {(!hasToken || !relayOk) && (
          <p className="text-xs text-app-text-muted bg-app-surface-subtle border border-app-card-border rounded-xl px-3 py-2">
            {!hasToken
              ? 'Jeton API Restarters non configuré : utilisez « Simuler / Aperçu à blanc » dès maintenant, ou renseignez votre jeton dans Réglages > Rapports.'
              : "Le mode d'envoi direct nécessite d'ouvrir l'application via le lanceur PC (.exe) pour relayer la requête authentifiée."}
          </p>
        )}

        {/* Liste éditable des appareils */}
        {loadingTickets ? (
          <p className="py-6 text-center text-xs text-app-text-muted">Chargement des appareils…</p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-xs text-app-text-muted">
            Aucun appareil terminé (Réparé, Réparable ou Irréparable) à publier pour cet événement.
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                : 'bg-warning/10 border-warning/30 text-warning'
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
      </div>
    </Modal>
  );
}
