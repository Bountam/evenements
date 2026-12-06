import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle,
  Focus,
  HandHeart,
  List,
  Megaphone,
  Store,
  Wrench
} from 'lucide-react';
import type { RepairTicket } from '../../../types';
import { networkManager } from '../../../network';
import { FOLLOW_UP_LABELS } from '../../../utils/repairLexicon';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import EmptyState from '../../shared/EmptyState';
import KpiFilterBar from '../../shared/KpiFilterBar';
import ScrollZone from '../../shared/ScrollZone';
import { showToast } from '../../shared/Toast';

interface AssistantCockpitProps {
  tickets: RepairTicket[];
  onReload: () => Promise<void>;
}

type AssistantFilter = 'all' | 'help' | 'call' | 'exit';

type AssistantActionItem =
  | { kind: 'help'; id: string; ticket: RepairTicket }
  | { kind: 'call'; id: string; ticket: RepairTicket }
  | { kind: 'exit'; id: string; ticket: RepairTicket };

export default function AssistantCockpit({ tickets, onReload }: AssistantCockpitProps) {
  const [showFullQueue, setShowFullQueue] = useState(false);
  const [filter, setFilter] = useState<AssistantFilter>('all');
  const [cursor, setCursor] = useState(0);
  const [handledExitIds, setHandledExitIds] = useState<string[]>([]);

  const helpAlerts = tickets.filter((t) => t.extraData?.helpRequest?.active === true);
  const pendingCalls = tickets.filter(
    (t) =>
      Boolean(t.extraData?.tableCallAt) &&
      !t.extraData?.companionInstalledAt &&
      (t.status === 'assigne' || t.status === 'en_cours')
  );
  const exitOrientations = tickets
    .filter(
      (t) =>
        ['repare', 'semi_repare', 'non_reparable'].includes(t.status) &&
        t.extraData?.followUpType &&
        t.extraData.followUpType !== 'aucune' &&
        !handledExitIds.includes(t.id)
    )
    .slice(0, 8);

  const allActions = useMemo<AssistantActionItem[]>(() => {
    return [
      ...helpAlerts.map((ticket) => ({ kind: 'help' as const, id: `help-${ticket.id}`, ticket })),
      ...pendingCalls.map((ticket) => ({ kind: 'call' as const, id: `call-${ticket.id}`, ticket })),
      ...exitOrientations.map((ticket) => ({ kind: 'exit' as const, id: `exit-${ticket.id}`, ticket }))
    ];
  }, [helpAlerts, pendingCalls, exitOrientations]);

  const priorityActions = useMemo(() => {
    if (filter === 'all') return allActions;
    return allActions.filter((a) => a.kind === filter);
  }, [allActions, filter]);

  const activeAction = priorityActions[cursor % Math.max(1, priorityActions.length)] || null;

  const resolveHelp = async (ticket: RepairTicket) => {
    const updated: RepairTicket = {
      ...ticket,
      updatedAt: Date.now(),
      extraData: {
        ...ticket.extraData,
        helpRequest: { ...(ticket.extraData?.helpRequest || { reason: '', requestedAt: Date.now() }), active: false }
      }
    };
    await networkManager.writeToDatabase('tickets', 'put', updated);
    showToast(`Aide notée comme prise en charge pour ${ticket.objectName}.`, 'success');
    setCursor(0);
    await onReload();
  };

  const confirmInstalled = async (ticket: RepairTicket) => {
    const updated: RepairTicket = {
      ...ticket,
      updatedAt: Date.now(),
      extraData: { ...ticket.extraData, companionInstalledAt: Date.now() }
    };
    await networkManager.writeToDatabase('tickets', 'put', updated);
    showToast(`${ticket.visitorName} installé(e) à la table.`, 'success');
    setCursor(0);
    await onReload();
  };

  const confirmExitHandled = (ticket: RepairTicket) => {
    setHandledExitIds((prev) => (prev.includes(ticket.id) ? prev : [...prev, ticket.id]));
    setCursor(0);
    showToast(`Orientation boutique notée pour ${ticket.visitorName}.`, 'success');
  };

  const changeFilter = (next: AssistantFilter) => {
    setFilter(next);
    setCursor(0);
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)] court:gap-3">
      {/* Colonne gauche : état global, KPIs cliquables et bascule de vue */}
      <div className="shrink-0 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-micro font-bold text-app-primary-ink block">Animateur assistant</span>
            <p className="text-sm font-display font-bold text-app-text" aria-live="polite">
              {allActions.length > 0
                ? `${allActions.length} action${allActions.length > 1 ? 's' : ''} en attente`
                : 'Aucune action urgente'}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowFullQueue((v) => !v)}
          >
            {showFullQueue ? (
              <>
                <Focus size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Vue 1 action</span>
              </>
            ) : (
              <>
                <List size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Voir toute la file</span>
              </>
            )}
          </Button>
        </div>

        <KpiFilterBar
          ariaLabel="Filtrer les actions de l'assistant"
          items={[
            {
              id: 'all',
              label: 'À traiter',
              value: allActions.length,
              tone: 'primary',
              active: filter === 'all',
              onClick: () => changeFilter('all'),
              icon: Activity
            },
            {
              id: 'help',
              label: 'Aide tables',
              value: helpAlerts.length,
              tone: helpAlerts.length > 0 ? 'warning' : 'neutral',
              active: filter === 'help',
              onClick: () => changeFilter('help'),
              icon: HandHeart
            },
            {
              id: 'call',
              label: 'Appels',
              value: pendingCalls.length,
              tone: 'info',
              active: filter === 'call',
              onClick: () => changeFilter('call'),
              icon: Megaphone
            },
            {
              id: 'exit',
              label: 'Sorties',
              value: exitOrientations.length,
              tone: 'neutral',
              active: filter === 'exit',
              onClick: () => changeFilter('exit'),
              icon: Store
            }
          ]}
        />

        {!showFullQueue && priorityActions.length > 1 && (
          <Button
            variant="subtle"
            size="sm"
            onClick={() => setCursor((c) => (c + 1) % priorityActions.length)}
            className="w-full"
          >
            <span>Action suivante ({(cursor % priorityActions.length) + 1}/{priorityActions.length})</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        )}
      </div>

      {/* Colonne droite : 1 action prioritaire ou file complète dans ScrollZone */}
      <ScrollZone className="flex-1 min-h-0 space-y-3 pr-1">
        {!showFullQueue ? (
          <Card as="section" aria-label="Action prioritaire de l'assistant" padding="md" className="space-y-4">
            {!activeAction ? (
              <EmptyState
                icon={CheckCircle}
                title="Tout est calme pour le moment"
                description="Dès qu'un réparateur demande de l'aide ou appelle une table, l'action apparaîtra ici."
                actionLabel={filter !== 'all' ? 'Voir toutes les actions' : undefined}
                onAction={filter !== 'all' ? () => changeFilter('all') : undefined}
                className="rounded-xl"
              />
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-app-primary-ink" aria-live="polite">
                    Action {(cursor % priorityActions.length) + 1} sur {priorityActions.length} ·{' '}
                    {activeAction.kind === 'help'
                      ? 'Aide demandée'
                      : activeAction.kind === 'call'
                        ? 'Appel de table'
                        : 'Orientation sortie'}
                  </span>
                </div>

                {activeAction.kind === 'help' && (
                  <Card variant="subtle" padding="md" className="rounded-xl border-2 border-warning/40 bg-warning-soft/40 space-y-4">
                    <div className="space-y-1.5">
                      <Badge tone="warning">
                        Table {activeAction.ticket.extraData?.tableNumber || '?'}
                      </Badge>
                      <h4 className="text-lg font-display font-bold text-app-text">
                        {activeAction.ticket.objectName}
                      </h4>
                      <p className="text-sm text-app-text">
                        Réparateur : <strong>{activeAction.ticket.assignedTechName || 'Technicien'}</strong> •{' '}
                        {activeAction.ticket.extraData?.helpRequest?.reason}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => void resolveHelp(activeAction.ticket)}
                      className="w-full rounded-lg"
                    >
                      <CheckCircle size={18} aria-hidden="true" />
                      <span>J'interviens / Résolu</span>
                    </Button>
                  </Card>
                )}

                {activeAction.kind === 'call' && (
                  <Card variant="highlight" padding="md" className="rounded-xl space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-lg font-display font-bold text-app-text">
                        {activeAction.ticket.visitorName} → Table {activeAction.ticket.extraData?.tableNumber || '?'}
                      </h4>
                      <p className="text-sm text-app-text-muted">
                        {activeAction.ticket.objectName} • Technicien :{' '}
                        <strong className="text-app-text">{activeAction.ticket.assignedTechName || '—'}</strong>
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => void confirmInstalled(activeAction.ticket)}
                      className="w-full rounded-lg"
                    >
                      <CheckCircle size={18} aria-hidden="true" />
                      <span>Installé à la table</span>
                    </Button>
                  </Card>
                )}

                {activeAction.kind === 'exit' && (
                  <Card variant="subtle" padding="md" className="rounded-xl space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-lg font-display font-bold text-app-text">
                        {activeAction.ticket.visitorName} — {activeAction.ticket.objectName}
                      </h4>
                      <p className="text-sm font-semibold text-app-primary-ink">
                        {FOLLOW_UP_LABELS[activeAction.ticket.extraData?.followUpType as keyof typeof FOLLOW_UP_LABELS]}
                        {activeAction.ticket.extraData?.followUpPart ? ` : ${activeAction.ticket.extraData.followUpPart}` : ''}
                        {activeAction.ticket.extraData?.followUpDetail ? ` (${activeAction.ticket.extraData.followUpDetail})` : ''}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => confirmExitHandled(activeAction.ticket)}
                      className="w-full rounded-lg"
                    >
                      <CheckCircle size={18} aria-hidden="true" />
                      <span>Orientation effectuée</span>
                    </Button>
                  </Card>
                )}
              </div>
            )}
          </Card>
        ) : (
          <div className="space-y-3">
            {(filter === 'all' || filter === 'help') && (
              <Card as="section" padding="md" className="space-y-3">
                <h3 className="text-base font-display font-bold text-app-text flex items-center gap-2">
                  <HandHeart size={18} className="text-warning" aria-hidden="true" />
                  <span>Demandes d'aide des réparateurs ({helpAlerts.length})</span>
                </h3>
                {helpAlerts.length === 0 ? (
                  <p className="text-xs text-app-text-muted py-2">Aucune demande d'aide en cours.</p>
                ) : (
                  <div className="space-y-2.5">
                    {helpAlerts.map((t) => (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-xl bg-warning-soft/50 border border-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="warning">Table {t.extraData?.tableNumber || '?'}</Badge>
                            <span className="font-display font-bold text-sm text-app-text">{t.objectName}</span>
                          </div>
                          <p className="text-xs text-app-text">
                            Réparateur : <strong>{t.assignedTechName || 'Technicien'}</strong> • {t.extraData?.helpRequest?.reason}
                          </p>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void resolveHelp(t)}
                          className="shrink-0 rounded-lg"
                        >
                          <CheckCircle size={15} aria-hidden="true" />
                          <span>J'interviens / Résolu</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {(filter === 'all' || filter === 'call') && (
              <Card as="section" padding="md" className="space-y-3">
                <h3 className="text-base font-display font-bold text-app-text flex items-center gap-2">
                  <Megaphone size={18} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Visiteurs appelés aux tables ({pendingCalls.length})</span>
                </h3>
                {pendingCalls.length === 0 ? (
                  <p className="text-xs text-app-text-muted py-2">Aucun appel de table en attente d'accompagnement.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingCalls.map((t) => (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <span className="text-sm font-display font-bold text-app-text block">
                            {t.visitorName} → Table {t.extraData?.tableNumber || '?'}
                          </span>
                          <span className="text-xs text-app-text-muted block">
                            {t.objectName} • Technicien : {t.assignedTechName || '—'}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void confirmInstalled(t)}
                          className="shrink-0 rounded-lg"
                        >
                          <CheckCircle size={15} className="text-app-primary-ink" aria-hidden="true" />
                          <span>Installé à la table</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {(filter === 'all' || filter === 'exit') && (
              <Card as="section" padding="md" className="space-y-3">
                <h3 className="text-base font-display font-bold text-app-text flex items-center gap-2">
                  <Store size={18} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Orientations de sortie & Boutique ({exitOrientations.length})</span>
                </h3>
                {exitOrientations.length === 0 ? (
                  <p className="text-xs text-app-text-muted py-2">Aucune orientation pièce ou boutique enregistrée.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {exitOrientations.map((t) => {
                      const followType = t.extraData?.followUpType as keyof typeof FOLLOW_UP_LABELS;
                      return (
                        <div key={t.id} className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-sm text-app-text">{t.visitorName}</span>
                            <Wrench size={14} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                          </div>
                          <p className="text-xs text-app-text-muted">{t.objectName}</p>
                          <p className="text-xs font-semibold text-app-primary-ink">
                            {FOLLOW_UP_LABELS[followType]}
                            {t.extraData?.followUpPart ? ` : ${t.extraData.followUpPart}` : ''}
                            {t.extraData?.followUpDetail ? ` (${t.extraData.followUpDetail})` : ''}
                          </p>
                          <Button
                            variant="subtle"
                            size="sm"
                            onClick={() => confirmExitHandled(t)}
                            className="w-full mt-1 rounded-lg"
                          >
                            <CheckCircle size={13} aria-hidden="true" />
                            <span>Orientation effectuée</span>
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </div>
        )}
      </ScrollZone>
    </div>
  );
}
