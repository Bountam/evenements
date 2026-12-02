import type { EventSettings, EventStatus } from '../types';
import type { BadgeTone } from '../components/shared/Badge';

export const EVENT_STATUSES: EventStatus[] = ['en_cours', 'a_venir', 'termine', 'archive'];

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  en_cours: 'En cours',
  a_venir: 'À venir',
  termine: 'Terminé',
  archive: 'Archivé'
};

export const EVENT_STATUS_TONES: Record<EventStatus, BadgeTone> = {
  en_cours: 'success',
  a_venir: 'info',
  termine: 'neutral',
  archive: 'neutral'
};

/** Retourne la date locale au format YYYY-MM-DD sans décalage UTC. */
export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Déduit le statut initial par défaut selon la date de l'événement. */
export function defaultStatusForDate(dateStr: string, now: Date = new Date()): EventStatus {
  const today = todayIsoDate(now);
  if (!dateStr || dateStr === today) return 'en_cours';
  if (dateStr > today) return 'a_venir';
  return 'termine';
}

/** Retourne le statut explicite d'un événement, ou le déduit de sa date pour la rétrocompatibilité. */
export function resolveEventStatus(event: Pick<EventSettings, 'status' | 'date'>, now: Date = new Date()): EventStatus {
  if (event.status && EVENT_STATUSES.includes(event.status)) {
    return event.status;
  }
  return defaultStatusForDate(event.date, now);
}
