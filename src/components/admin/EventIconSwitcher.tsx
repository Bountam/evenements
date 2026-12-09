import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  LayoutGrid,
  Plus
} from 'lucide-react';
import type { EventSettings } from '../../types';
import type { EventLiveSummary } from '../../utils/adminMetrics';
import { EVENT_STATUS_LABELS, resolveEventStatus } from '../../utils/eventStatus';
import { getEventTypeLabel } from '../../utils/eventLabels';
import { MATRICES_LIST } from '../MatrixSelector';
import Modal from '../shared/Modal';
import Button from '../shared/Button';
import Badge from '../shared/Badge';

interface EventIconSwitcherProps {
  activeEvent: EventSettings;
  allEvents: EventSettings[];
  summaries: Record<string, EventLiveSummary>;
  otherAlertsCount: number;
  onSelectEvent: (evt: EventSettings) => void;
  onLeaveToControlTower: () => void;
  onCreateNewEvent?: () => void;
}

export default function EventIconSwitcher({
  activeEvent,
  allEvents,
  summaries,
  otherAlertsCount,
  onSelectEvent,
  onLeaveToControlTower,
  onCreateNewEvent
}: EventIconSwitcherProps) {
  const [open, setOpen] = useState(false);

  const activeMatrix = MATRICES_LIST.find((m) => m.type === activeEvent.type) || MATRICES_LIST[0];
  const ActiveIcon = activeMatrix.icon;

  const { liveEvents, upcomingEvents } = useMemo(() => {
    const live: EventSettings[] = [];
    const upcoming: EventSettings[] = [];
    for (const evt of allEvents) {
      const st = resolveEventStatus(evt);
      if (st === 'en_cours' || evt.id === activeEvent.id) live.push(evt);
      else if (st === 'a_venir') upcoming.push(evt);
    }
    return { liveEvents: live, upcomingEvents: upcoming };
  }, [allEvents, activeEvent.id]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Changer d'événement (${activeEvent.name})${otherAlertsCount > 0 ? `, ${otherAlertsCount} alerte(s) sur d'autres activités` : ''}`}
        title={`${activeEvent.name} — Basculer d'événement ou ouvrir la Tour de contrôle`}
        className="relative inline-flex items-center gap-1.5 sm:gap-2 min-h-9 sm:min-h-10 px-1.5 sm:px-2.5 py-1 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-app-text cursor-pointer transition-colors duration-150 min-w-0 max-w-[160px] sm:max-w-[260px] md:max-w-[320px]"
      >
        <span className="relative w-8 h-8 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
          <ActiveIcon size={17} aria-hidden="true" />
          {otherAlertsCount > 0 && (
            <span
              data-testid="other-events-alert-badge"
              className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-danger text-white text-micro font-bold leading-none flex items-center justify-center border border-app-header tabular-nums"
            >
              {otherAlertsCount}
            </span>
          )}
        </span>
        <span className="max-sm:hidden truncate font-display font-bold text-sm text-app-text">
          {activeEvent.name}
        </span>
        <ChevronDown size={14} className="text-app-text-muted shrink-0" aria-hidden="true" />
      </button>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Activités & Tour de contrôle"
        icon={LayoutGrid}
        maxWidth="max-w-lg"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            {onCreateNewEvent && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setOpen(false);
                  onCreateNewEvent();
                }}
              >
                <Plus size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Nouvel événement</span>
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setOpen(false);
                onLeaveToControlTower();
              }}
              className="flex-1 sm:flex-initial"
            >
              <LayoutGrid size={15} aria-hidden="true" />
              <span>Tour de contrôle</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-app-text-muted">Événements en cours</p>
            <div className="space-y-2">
              {liveEvents.map((evt) => {
                const isCurrent = evt.id === activeEvent.id;
                const summary = summaries[evt.id];
                const alerts = summary?.alerts.length ?? 0;
                const matrix = MATRICES_LIST.find((m) => m.type === evt.type) || MATRICES_LIST[0];
                const Icon = matrix.icon;
                const status = resolveEventStatus(evt);

                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!isCurrent) onSelectEvent(evt);
                    }}
                    className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors duration-150 ${
                      isCurrent
                        ? 'bg-app-primary-soft/70 border-2 border-primary'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="w-9 h-9 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink flex items-center justify-center shrink-0">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-sm text-app-text truncate">{evt.name}</span>
                          {status !== 'en_cours' && <Badge tone="neutral">{EVENT_STATUS_LABELS[status]}</Badge>}
                        </div>
                        <span className="text-micro text-app-text-muted block truncate">
                          {getEventTypeLabel(evt.type)}
                          {summary
                            ? ` • ${summary.kpis.map((k) => `${k.value} ${k.label.toLowerCase()}`).join(' · ')}`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {alerts > 0 && (
                        <Badge tone="danger">
                          <AlertTriangle size={12} aria-hidden="true" />
                          <span className="tabular-nums">{alerts}</span>
                        </Badge>
                      )}
                      {isCurrent && <Check size={16} className="text-app-primary-ink" aria-hidden="true" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {upcomingEvents.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-app-card-border">
              <p className="text-xs font-semibold text-app-text-muted">À venir ({upcomingEvents.length})</p>
              <div className="space-y-1.5">
                {upcomingEvents.slice(0, 4).map((evt) => (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSelectEvent(evt);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-display font-bold text-xs text-app-text truncate">{evt.name}</span>
                    <span className="text-micro text-app-text-muted shrink-0">{evt.date}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
