import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import Badge from '../shared/Badge';
import Button from '../shared/Button';
import ScrollZone from '../shared/ScrollZone';

export interface EventIconSwitcherProps {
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
  const [shiftX, setShiftX] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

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

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Empêcher tout débordement à droite sur petit écran (ex. cellulaire 360 px)
  useLayoutEffect(() => {
    if (!open) {
      setShiftX(0);
      return;
    }
    const clampToViewport = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const margin = 12;
      const overflowRight = rect.right - (window.innerWidth - margin);
      if (overflowRight > 0) {
        setShiftX((prev) => prev - overflowRight);
      } else if (rect.left < margin) {
        setShiftX((prev) => prev + (margin - rect.left));
      }
    };
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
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
        <span className="max-sm:hidden font-display font-bold text-sm text-app-text leading-tight line-clamp-1">
          {activeEvent.name}
        </span>
        <ChevronDown
          size={14}
          className={`text-app-text-muted shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="region"
          aria-label="Sélecteur d'événement"
          style={shiftX !== 0 ? { transform: `translateX(${shiftX}px)` } : undefined}
          className="absolute left-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-1.5rem)] p-2 rounded-2xl [--radius-outer:1rem] [--radius-pad:0.5rem] bg-app-card border border-app-card-border shadow-xl flex flex-col gap-2"
        >
          <ScrollZone className="max-h-72 court:max-h-[50dvh] space-y-2.5">
            <div className="space-y-1.5">
              <p className="px-1.5 text-xs font-semibold text-app-text-muted">Événements en cours</p>
              <div className="space-y-1.5">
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
                      className={`w-full p-2.5 rounded-concentric border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors duration-150 ${
                        isCurrent
                          ? 'bg-app-primary-soft/70 border-2 border-primary'
                          : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-8 h-8 rounded-md bg-app-card border border-app-card-border text-app-primary-ink flex items-center justify-center shrink-0">
                          <Icon size={15} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display font-bold text-sm text-app-text text-balance break-words leading-tight">
                              {evt.name}
                            </span>
                            {status !== 'en_cours' && <Badge tone="neutral">{EVENT_STATUS_LABELS[status]}</Badge>}
                          </div>
                          <span className="text-micro text-app-text-muted block break-words leading-snug">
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
                        {isCurrent && <Check size={15} className="text-app-primary-ink" aria-hidden="true" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {upcomingEvents.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-app-card-border">
                <p className="px-1.5 text-xs font-semibold text-app-text-muted">
                  À venir ({upcomingEvents.length})
                </p>
                <div className="space-y-1">
                  {upcomingEvents.slice(0, 4).map((evt) => (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSelectEvent(evt);
                      }}
                      className="w-full px-2.5 py-2 rounded-concentric bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors duration-150"
                    >
                      <span className="font-display font-bold text-xs text-app-text text-balance break-words leading-tight">
                        {evt.name}
                      </span>
                      <span className="text-micro text-app-text-muted shrink-0 tabular-nums">{evt.date}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </ScrollZone>

          <div className="pt-2 border-t border-app-card-border flex flex-wrap items-center gap-1.5">
            {onCreateNewEvent && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="rounded-concentric flex-1"
                onClick={() => {
                  setOpen(false);
                  onCreateNewEvent();
                }}
              >
                <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Nouvel événement</span>
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="rounded-concentric flex-1"
              onClick={() => {
                setOpen(false);
                onLeaveToControlTower();
              }}
            >
              <LayoutGrid size={14} aria-hidden="true" />
              <span>Tour de contrôle</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
