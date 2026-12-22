import React, { useEffect, useRef, useState } from 'react';
import { Layers, LayoutGrid, Check, FileSpreadsheet, ChevronDown, Pin } from 'lucide-react';
import type { EventSettings } from '../../types';
import { db } from '../../db';
import Modal from '../shared/Modal';
import Button from './Button';
import Badge from './Badge';
import { getEventTypeLabel } from '../../utils/eventLabels';
import { exportConsolidatedMultiEventXlsx } from '../../utils/impactReport';
import { exportEventsToOdoo, exportRegistrationsToOdoo } from '../../utils/odooEventExchange';
import { downloadMultiEventBackup } from '../../utils/backupFile';
import { showToast } from '../shared/Toast';
import ScrollZone from './ScrollZone';

interface MultiEventControlBarProps {
  activeEvent: EventSettings;
  onSelectEvent: (evt: EventSettings) => void;
}

const PINNED_KEY = 'insertech_pinned_event_ids';

function useMultiEventState(activeEvent: EventSettings) {
  const [allEvents, setAllEvents] = useState<EventSettings[]>([]);
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(PINNED_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [showTower, setShowTower] = useState(false);

  useEffect(() => {
    db.events.toArray().then((list) => setAllEvents(list.sort((a, b) => b.createdAt - a.createdAt)));
  }, [activeEvent.id]);

  useEffect(() => {
    const merged = Array.from(new Set([activeEvent.id, ...pinnedIds]));
    localStorage.setItem(PINNED_KEY, JSON.stringify(merged));
  }, [activeEvent.id, pinnedIds]);

  const effectiveIds = Array.from(new Set([activeEvent.id, ...pinnedIds]));
  const pinnedEvents = allEvents.filter((e) => effectiveIds.includes(e.id));

  useEffect(() => {
    if (!showTower) return;
    Promise.all(
      pinnedEvents.map(async (evt) => {
        const [tCount, pCount, aCount] = await Promise.all([
          db.tickets.where('eventId').equals(evt.id).count(),
          db.participants.where('eventId').equals(evt.id).count(),
          db.attendees.where('eventId').equals(evt.id).count(),
        ]);
        return [evt.id, tCount + pCount + aCount] as const;
      })
    ).then((entries) => setCounts(Object.fromEntries(entries)));
  }, [showTower, pinnedEvents.length]);

  const togglePin = (id: string) => {
    if (id === activeEvent.id) return;
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return { allEvents, effectiveIds, pinnedEvents, counts, showTower, setShowTower, togglePin };
}

// Sélecteur compact intégré directement dans le titre cliquable de l'en-tête Laptop
export function MultiEventHeaderSelector({ activeEvent, onSelectEvent }: MultiEventControlBarProps) {
  const { allEvents, effectiveIds, pinnedEvents, counts, showTower, setShowTower, togglePin } =
    useMultiEventState(activeEvent);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (allEvents.length <= 1) {
    return (
      <h1
        className="text-sm sm:text-base font-black text-app-text truncate uppercase font-display max-w-[140px] sm:max-w-[240px] md:max-w-[300px]"
        title={activeEvent.name}
      >
        {activeEvent.name}
      </h1>
    );
  }

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={`${activeEvent.name} — Changer ou gérer plusieurs événements`}
        className="inline-flex items-center gap-1.5 min-h-9 max-w-[150px] sm:max-w-[240px] md:max-w-[300px] px-2.5 py-1 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-app-text font-bold text-sm font-display cursor-pointer transition-colors duration-150"
      >
        <span className="truncate">{activeEvent.name}</span>
        {pinnedEvents.length > 1 && (
          <span className="px-1.5 py-0.5 rounded-md bg-app-primary-soft text-app-primary-ink text-micro tabular-nums font-bold shrink-0">
            {pinnedEvents.length}
          </span>
        )}
        <ChevronDown size={14} className={`shrink-0 text-app-text-muted transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute left-0 top-full mt-1.5 w-80 max-w-[90vw] p-2 rounded-2xl bg-app-card border border-app-card-border shadow-xl z-50 space-y-1.5"
        >
          <p className="px-2 py-1 text-micro font-semibold text-app-text-muted">
            Activités récentes ({pinnedEvents.length} épinglées)
          </p>
          <ScrollZone className="max-h-56 space-y-1">
            {pinnedEvents.map((evt) => {
              const isCurrent = evt.id === activeEvent.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectEvent(evt);
                  }}
                  className={`w-full min-h-10 px-3 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer text-xs font-display font-bold ${
                    isCurrent
                      ? 'bg-primary text-secondary border-primary'
                      : 'bg-app-surface-subtle text-app-text border-app-card-border hover:border-app-primary-soft-border'
                  }`}
                >
                  <span className="truncate">{evt.name}</span>
                  {isCurrent && <Check size={14} className="shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </ScrollZone>
          <div className="pt-1.5 border-t border-app-card-border flex flex-wrap gap-1.5">
            {pinnedEvents.length > 1 && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => {
                  setMenuOpen(false);
                  setShowTower(true);
                }}
                className="flex-1 rounded-lg !bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink"
              >
                <LayoutGrid size={13} aria-hidden="true" />
                <span>Tour de contrôle</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setMenuOpen(false);
                setShowPicker(true);
              }}
              className="flex-1 rounded-lg"
            >
              <Pin size={13} className="text-app-primary-ink" aria-hidden="true" />
              <span>Épingler</span>
            </Button>
          </div>
        </div>
      )}

      <Modal isOpen={showTower} onClose={() => setShowTower(false)} title="Tour de contrôle multi-événements" icon={LayoutGrid}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pinnedEvents.map((evt) => (
              <div key={evt.id} className="p-4 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <Badge tone="primary">{getEventTypeLabel(evt.type)}</Badge>
                  <span className="font-display font-bold text-sm text-app-text truncate block">{evt.name}</span>
                  <span className="text-xs text-app-text-muted tabular-nums">{counts[evt.id] ?? 0} fiches enregistrées</span>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => {
                    setShowTower(false);
                    onSelectEvent(evt);
                  }}
                >
                  Ouvrir
                </Button>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-app-card-border flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await exportEventsToOdoo(effectiveIds, 'xlsx');
                  if (res.status === 'enregistre') showToast(`Événements Odoo : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Odoo.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Événements Odoo (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await exportRegistrationsToOdoo(effectiveIds, 'xlsx', { includeAnswers: false });
                  if (res.status === 'enregistre') showToast(`Participants Odoo (${res.participantCount}) : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Participants Odoo.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Participants Odoo (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await downloadMultiEventBackup(effectiveIds);
                  if (res.status === 'enregistre') showToast(`Sauvegarde JSON : ${res.fileName}`, 'success');
                } catch {
                  showToast('Erreur lors de la sauvegarde JSON.', 'error');
                }
              }}
            >
              <Layers size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Sauvegarde JSON</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={async () => {
                try {
                  const file = await exportConsolidatedMultiEventXlsx(effectiveIds);
                  showToast(`Bilan consolidé exporté : ${file}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export consolidé.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} aria-hidden="true" />
              <span>Bilan consolidé (.xlsx)</span>
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showPicker} onClose={() => setShowPicker(false)} title="Gérer plusieurs événements ensemble" icon={Layers}>
        <div className="space-y-2">
          {allEvents.map((evt) => {
            const pinned = effectiveIds.includes(evt.id);
            return (
              <button
                key={evt.id}
                type="button"
                onClick={() => togglePin(evt.id)}
                className={`w-full min-h-12 px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  pinned ? 'bg-app-primary-soft border-app-primary-soft-border text-app-text' : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                }`}
              >
                <span className="text-sm font-display font-bold">{evt.name}</span>
                {pinned && <Check size={16} className="text-app-primary-ink shrink-0" />}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

export default function MultiEventControlBar({ activeEvent, onSelectEvent }: MultiEventControlBarProps) {
  const { allEvents, effectiveIds, pinnedEvents, counts, showTower, setShowTower, togglePin } =
    useMultiEventState(activeEvent);
  const [showPicker, setShowPicker] = useState(false);

  if (allEvents.length <= 1) return null;

  return (
    <div className="max-w-7xl mx-auto mb-4 space-y-3">
      <div className="bg-app-card border border-app-card-border rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {pinnedEvents.map((evt) => (
            <Button
              key={evt.id}
              variant={evt.id === activeEvent.id ? 'primary' : 'secondary'}
              size="sm"
              className="rounded-md"
              onClick={() => onSelectEvent(evt)}
            >
              {evt.name}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pinnedEvents.length > 1 && (
            <Button
              variant="subtle"
              size="sm"
              onClick={() => setShowTower((v) => !v)}
              className="rounded-md !bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink"
            >
              <LayoutGrid size={14} aria-hidden="true" />
              <span>Tour de contrôle</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" className="rounded-md" onClick={() => setShowPicker(true)}>
            <Layers size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>Multi-événements</span>
          </Button>
        </div>
      </div>

      {showTower && pinnedEvents.length > 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pinnedEvents.map((evt) => (
            <div key={evt.id} className="p-4 rounded-2xl surface-card flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <Badge tone="primary">{getEventTypeLabel(evt.type)}</Badge>
                <span className="font-display font-bold text-sm text-app-text truncate block">{evt.name}</span>
                <span className="text-xs text-app-text-muted tabular-nums">{counts[evt.id] ?? 0} fiches enregistrées</span>
              </div>
              <Button variant="primary" size="sm" onClick={() => onSelectEvent(evt)}>
                Ouvrir
              </Button>
            </div>
          ))}
          <div className="sm:col-span-2 pt-2 border-t border-app-card-border flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await exportEventsToOdoo(effectiveIds, 'xlsx');
                  if (res.status === 'enregistre') showToast(`Événements Odoo : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Odoo.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} className="text-app-primary-ink" />
              <span>Événements Odoo (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await exportRegistrationsToOdoo(effectiveIds, 'xlsx', { includeAnswers: false });
                  if (res.status === 'enregistre') showToast(`Participants Odoo (${res.participantCount}) : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Participants Odoo.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} className="text-app-primary-ink" />
              <span>Participants Odoo (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                try {
                  const res = await downloadMultiEventBackup(effectiveIds);
                  if (res.status === 'enregistre') showToast(`Sauvegarde JSON : ${res.fileName}`, 'success');
                } catch {
                  showToast('Erreur lors de la sauvegarde JSON.', 'error');
                }
              }}
            >
              <Layers size={15} className="text-app-primary-ink" />
              <span>Sauvegarde JSON</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={async () => {
                try {
                  const file = await exportConsolidatedMultiEventXlsx(effectiveIds);
                  showToast(`Bilan consolidé exporté : ${file}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export consolidé.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} />
              <span>Bilan consolidé (.xlsx)</span>
            </Button>
          </div>
        </div>
      )}

      <Modal isOpen={showPicker} onClose={() => setShowPicker(false)} title="Gérer plusieurs événements ensemble" icon={Layers}>
        <div className="space-y-2">
          {allEvents.map((evt) => {
            const pinned = effectiveIds.includes(evt.id);
            return (
              <button
                key={evt.id}
                type="button"
                onClick={() => togglePin(evt.id)}
                className={`w-full min-h-12 px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  pinned ? 'bg-app-primary-soft border-app-primary-soft-border text-app-text' : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                }`}
              >
                <span className="text-sm font-display font-bold">{evt.name}</span>
                {pinned && <Check size={16} className="text-app-primary-ink shrink-0" />}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
