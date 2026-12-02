import { useEffect, useState } from 'react';
import { db, registerSyncListener } from '../db';
import { networkManager } from '../network';
import type {
  EventSettings,
  EventStatus,
  GenericAttendee,
  Participant,
  RepairTicket,
  Technician,
  TrackState
} from '../types';
import { resolveEventStatus } from './eventStatus';
import { isInstallActive, isInstallDone, isInstallFailed } from './installFest';
import { hasValidTime } from './ranking';

export type KpiTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

export interface EventKpiItem {
  id: string;
  label: string;
  value: number | string;
  tone: KpiTone;
}

export interface EventLiveAlert {
  id: string;
  label: string;
  detail?: string;
  severity: 'warning' | 'danger';
  targetFilter?: string;
  itemId?: string;
}

export interface EventLiveSummary {
  eventId: string;
  status: EventStatus;
  kpis: EventKpiItem[];
  alerts: EventLiveAlert[];
  totalRecords: number;
}

export interface AllEventRecords {
  tickets: RepairTicket[];
  technicians: Technician[];
  participants: Participant[];
  attendees: GenericAttendee[];
}

const LATE_REPAIR_MIN = 45;
const LATE_INSTALL_MIN = 60;
const LATE_TRACK_MIN = 10;

/** Calcule en un coup d'œil les 3 KPI et les alertes d'un événement selon son type. */
export function computeEventLiveSummary(
  event: EventSettings,
  records: AllEventRecords,
  tracks: Record<number, TrackState> = {},
  now: number = Date.now()
): EventLiveSummary {
  const status = resolveEventStatus(event, new Date(now));
  const isLive = status === 'en_cours';

  if (event.type === 'reparothon') {
    const tickets = records.tickets.filter((t) => t.eventId === event.id);
    const techs = records.technicians.filter((t) => t.eventId === event.id);
    const waiting = tickets.filter((t) => t.status === 'en_attente');
    const active = tickets.filter((t) => t.status === 'assigne' || t.status === 'en_cours');
    const done = tickets.filter((t) => t.status === 'repare' || t.status === 'semi_repare');

    const alerts: EventLiveAlert[] = [];
    if (isLive) {
      for (const t of tickets) {
        if (t.extraData?.helpRequest?.active) {
          alerts.push({
            id: `help-${t.id}`,
            label: `Aide demandée : ${t.objectName}`,
            detail: t.extraData.helpRequest.reason || t.assignedTechName || t.visitorName,
            severity: 'danger',
            targetFilter: 'alerts',
            itemId: t.id
          });
        }
      }
      for (const t of active) {
        const startAt = t.extraData?.serviceStartedAt || t.updatedAt;
        const mins = Math.max(0, Math.floor((now - startAt) / 60_000));
        if (mins > LATE_REPAIR_MIN) {
          alerts.push({
            id: `late-${t.id}`,
            label: `Dépassement (${mins} min) : ${t.objectName}`,
            detail: t.assignedTechName || 'Table en cours',
            severity: 'warning',
            targetFilter: 'tables',
            itemId: t.id
          });
        }
      }
      const freeTechs = techs.filter((tc) => tc.status === 'libre').length;
      if (waiting.length >= 5 && freeTechs === 0) {
        alerts.push({
          id: `queue-${event.id}`,
          label: `${waiting.length} appareils en attente`,
          detail: 'Aucune table libre actuellement',
          severity: 'warning',
          targetFilter: 'queue'
        });
      }
    }

    return {
      eventId: event.id,
      status,
      kpis: [
        { id: 'queue', label: 'Attente', value: waiting.length, tone: waiting.length >= 5 ? 'warning' : 'info' },
        { id: 'tables', label: 'En cours', value: active.length, tone: 'primary' },
        { id: 'done', label: 'Réparés', value: done.length, tone: 'success' }
      ],
      alerts,
      totalRecords: tickets.length
    };
  }

  if (event.type === 'kiosque_concours') {
    const participants = records.participants.filter((p) => p.eventId === event.id);
    const ownIds = new Set(participants.map((p) => p.id));
    const activeTracks = Object.values(tracks).filter(
      (tr) =>
        tr.participantId &&
        tr.participantId !== 'autre-evenement' &&
        (tr.eventId ? tr.eventId === event.id : ownIds.has(tr.participantId))
    );
    const runningTracks = activeTracks.filter((tr) => tr.isRunning);
    const onTrackIds = new Set(activeTracks.map((tr) => tr.participantId).filter(Boolean));
    const ranked = participants.filter((p) => hasValidTime(p));
    const waiting = participants.filter((p) => !hasValidTime(p) && !onTrackIds.has(p.id));

    const alerts: EventLiveAlert[] = [];
    if (isLive) {
      for (const tr of runningTracks) {
        const elapsedMs = tr.elapsedBeforeStart + (tr.startTime ? Math.max(0, now - tr.startTime) : 0);
        const mins = Math.floor(elapsedMs / 60_000);
        if (mins >= LATE_TRACK_MIN) {
          alerts.push({
            id: `track-${tr.trackId}`,
            label: `Piste ${tr.trackId} longue (${mins} min)`,
            detail: tr.participantName || undefined,
            severity: 'warning',
            targetFilter: 'tracks'
          });
        }
      }
      if (waiting.length >= 4 && activeTracks.length === 0) {
        alerts.push({
          id: `concours-queue-${event.id}`,
          label: `${waiting.length} participants en file`,
          detail: 'Toutes les pistes sont libres',
          severity: 'warning',
          targetFilter: 'queue'
        });
      }
    }

    return {
      eventId: event.id,
      status,
      kpis: [
        { id: 'tracks', label: 'Pistes', value: activeTracks.length, tone: runningTracks.length > 0 ? 'primary' : 'info' },
        { id: 'queue', label: 'En file', value: waiting.length, tone: waiting.length >= 4 ? 'warning' : 'neutral' },
        { id: 'ranked', label: 'Classés', value: ranked.length, tone: 'success' }
      ],
      alerts,
      totalRecords: participants.length
    };
  }

  if (event.type === 'install_fest_linux') {
    const tickets = records.tickets.filter((t) => t.eventId === event.id);
    const techs = records.technicians.filter((t) => t.eventId === event.id);
    const active = tickets.filter(isInstallActive);
    const done = tickets.filter(isInstallDone);
    const failed = tickets.filter(isInstallFailed);
    const waiting = tickets.filter((t) => !isInstallActive(t) && !isInstallDone(t) && !isInstallFailed(t));

    const alerts: EventLiveAlert[] = [];
    if (isLive) {
      for (const t of active) {
        const mins = Math.max(0, Math.floor((now - (t.updatedAt || t.createdAt)) / 60_000));
        if (mins > LATE_INSTALL_MIN) {
          alerts.push({
            id: `if-late-${t.id}`,
            label: `Installation longue (${mins} min)`,
            detail: `${t.visitorName} • ${t.objectName}`,
            severity: 'warning',
            targetFilter: 'active',
            itemId: t.id
          });
        }
      }
      if (failed.length > 0) {
        alerts.push({
          id: `if-fail-${event.id}`,
          label: `${failed.length} installation${failed.length > 1 ? 's' : ''} en échec`,
          severity: 'danger',
          targetFilter: 'active'
        });
      }
      if (waiting.length >= 4 && techs.filter((tc) => tc.status === 'libre').length === 0) {
        alerts.push({
          id: `if-queue-${event.id}`,
          label: `${waiting.length} en attente sans bénévole libre`,
          severity: 'warning',
          targetFilter: 'queue'
        });
      }
    }

    return {
      eventId: event.id,
      status,
      kpis: [
        { id: 'queue', label: 'Attente', value: waiting.length, tone: waiting.length > 0 ? 'info' : 'neutral' },
        { id: 'active', label: 'En install', value: active.length, tone: 'primary' },
        { id: 'done', label: 'Installés', value: done.length, tone: 'success' }
      ],
      alerts,
      totalRecords: tickets.length
    };
  }

  // Formations, Fresque, Conférence, Communauté
  const attendees = records.attendees.filter((a) => a.eventId === event.id);
  const present = attendees.filter((a) => a.presenceConfirmed);
  const evaluated = attendees.filter(
    (a) => a.feedbackScore !== undefined || Boolean(a.extraData?.progression?.levelAfter)
  );
  const needHelp = attendees.filter((a) => a.extraData?.progression?.coachStatus === 'a_aider');

  const alerts: EventLiveAlert[] = [];
  if (isLive && needHelp.length > 0) {
    alerts.push({
      id: `coach-${event.id}`,
      label: `${needHelp.length} apprenant${needHelp.length > 1 ? 's' : ''} à accompagner`,
      severity: 'warning',
      targetFilter: 'help'
    });
  }

  return {
    eventId: event.id,
    status,
    kpis: [
      { id: 'present', label: 'Présents', value: present.length, tone: 'primary' },
      { id: 'registered', label: 'Inscrits', value: attendees.length, tone: 'info' },
      { id: 'evaluated', label: 'Évalués', value: evaluated.length, tone: 'success' }
    ],
    alerts,
    totalRecords: attendees.length
  };
}

/** Compte uniquement les alertes des AUTRES événements actuellement en cours. */
export function otherActiveAlertsCount(
  summaries: Record<string, EventLiveSummary>,
  activeEventId?: string | null
): number {
  let total = 0;
  for (const summary of Object.values(summaries)) {
    if (summary.eventId === activeEventId) continue;
    if (summary.status !== 'en_cours') continue;
    total += summary.alerts.length;
  }
  return total;
}

/** Hook temps réel des résumés vivants pour l'ensemble des événements en base. */
export function useAllEventsLiveSummaries(events: EventSettings[]) {
  const [summaries, setSummaries] = useState<Record<string, EventLiveSummary>>({});
  const [tick, setTick] = useState(0);

  const eventSignature = events.map((e) => `${e.id}:${e.status || ''}:${e.date}`).join('|');

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      if (events.length === 0) {
        if (!cancelled) setSummaries({});
        return;
      }
      try {
        const [tickets, technicians, participants, attendees] = await Promise.all([
          db.tickets.toArray(),
          db.technicians.toArray(),
          db.participants.toArray(),
          db.attendees.toArray()
        ]);
        if (cancelled) return;
        const records: AllEventRecords = { tickets, technicians, participants, attendees };
        const tracks = networkManager.tracksState;
        const now = Date.now();
        const next: Record<string, EventLiveSummary> = {};
        for (const evt of events) {
          next[evt.id] = computeEventLiveSummary(evt, records, tracks, now);
        }
        setSummaries(next);
      } catch {
        // IndexedDB momentanément occupée : prochain cycle mettra à jour
      }
    };

    void refresh();
    const unsub = registerSyncListener(() => {
      void refresh();
    });
    const timer = window.setInterval(() => setTick((t) => t + 1), 15_000);
    return () => {
      cancelled = true;
      unsub();
      window.clearInterval(timer);
    };
  }, [eventSignature, tick]);

  return summaries;
}
