import type { EventSettings } from '../types';

export const HOLIDAY_CHASE_CHANNEL = 'insertech_holiday_chase';
export const HOLIDAY_CHASE_TRIGGER_PREFIX = 'insertech_holiday_chase_trigger_';

// Rareté : premier passage aléatoire entre 2 et 4 minutes, puis entre 4 et 6 minutes
export const FIRST_CHASE_MIN_MS = 120_000;
export const FIRST_CHASE_MAX_MS = 240_000;
export const NEXT_CHASE_MIN_MS = 240_000;
export const NEXT_CHASE_MAX_MS = 360_000;

/** Indique si la poursuite surprise de Noël sur l'Écran Public est activée (vrai par défaut). */
export function isHolidayChaseEnabled(event?: EventSettings | null): boolean {
  if (event?.extraData?.holidayChaseEnabled === false) {
    return false;
  }
  return true;
}

/** Déclenche immédiatement une poursuite de Noël sur les Écrans Publics ouverts pour cet événement. */
export function triggerHolidayChase(eventId: string): void {
  const at = Date.now();
  try {
    localStorage.setItem(`${HOLIDAY_CHASE_TRIGGER_PREFIX}${eventId}`, String(at));
  } catch {
    // Stockage local indisponible (navigation privée)
  }
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      const channel = new BroadcastChannel(HOLIDAY_CHASE_CHANNEL);
      channel.postMessage({ type: 'TRIGGER_CHASE', eventId, at });
      channel.close();
    } catch {
      // BroadcastChannel indisponible
    }
  }
}

/** Souscrit aux déclenchements manuels inter-onglets pour cet événement. */
export function subscribeHolidayChaseTrigger(eventId: string, onTrigger: () => void): () => void {
  let lastHandledAt = 0;

  const invokeIfFresh = (at: number) => {
    if (at - lastHandledAt < 800) return;
    lastHandledAt = at;
    onTrigger();
  };

  let channel: BroadcastChannel | null = null;
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(HOLIDAY_CHASE_CHANNEL);
      channel.onmessage = (ev: MessageEvent<{ type?: string; eventId?: string; at?: number }>) => {
        if (ev.data?.type === 'TRIGGER_CHASE' && ev.data?.eventId === eventId) {
          invokeIfFresh(typeof ev.data.at === 'number' ? ev.data.at : Date.now());
        }
      };
    } catch {
      channel = null;
    }
  }

  const storageKey = `${HOLIDAY_CHASE_TRIGGER_PREFIX}${eventId}`;
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === storageKey && ev.newValue) {
      const parsed = Number(ev.newValue);
      invokeIfFresh(Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now());
    }
  };

  window.addEventListener('storage', onStorage);

  return () => {
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignorer
      }
    }
    window.removeEventListener('storage', onStorage);
  };
}
