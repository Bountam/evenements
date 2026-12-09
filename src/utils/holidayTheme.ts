import { useEffect, useState } from 'react';
import type { EventSettings } from '../types';

export const HOLIDAY_STORAGE_KEY = 'insertech_holiday_mode';
export const HOLIDAY_CHANGE_EVENT = 'insertech-holiday-change';

// Surcharge globale issue de l'événement actif (évite de passer event en prop à chaque Card / EmptyState)
let activeEventHolidayOverride: boolean | undefined = undefined;

export function setActiveEventHolidayMode(val: boolean | undefined): void {
  if (activeEventHolidayOverride === val) return;
  activeEventHolidayOverride = val;
  if (typeof document !== 'undefined') {
    if (typeof val === 'boolean') {
      document.documentElement.dataset.holidayMode = val ? 'true' : 'false';
    } else {
      delete document.documentElement.dataset.holidayMode;
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HOLIDAY_CHANGE_EVENT));
  }
}

/** Indique si la date fournie tombe en décembre (mois 11 en base 0). */
export function isDecemberNow(now: Date = new Date()): boolean {
  return now.getMonth() === 11;
}

/** Lit la préférence locale explicite ('true' / 'false'), ou null si automatique. */
export function readLocalHolidayPreference(): boolean | null {
  try {
    const raw = localStorage.getItem(HOLIDAY_STORAGE_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

/** Enregistre une préférence locale explicite (ou null pour revenir au mode automatique) et notifie l'application. */
export function writeLocalHolidayPreference(val: boolean | null): void {
  try {
    if (val === null) localStorage.removeItem(HOLIDAY_STORAGE_KEY);
    else localStorage.setItem(HOLIDAY_STORAGE_KEY, val ? 'true' : 'false');
  } catch {
    // Stockage local indisponible (navigation privée)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HOLIDAY_CHANGE_EVENT));
  }
}

/**
 * Résout si le Mode « Temps des Fêtes » est actif :
 * 1. Réglage explicite sur l'événement (synchronisé PC → tablettes & Écran Public) ;
 * 2. Réglage de l'événement actif déjà propagé ;
 * 3. À défaut, préférence locale sur cet appareil ;
 * 4. À défaut, activé automatiquement en décembre et désactivé le reste de l'année.
 */
export function isHolidayModeEnabled(event?: EventSettings | null): boolean {
  if (typeof event?.extraData?.holidayMode === 'boolean') {
    return event.extraData.holidayMode;
  }
  if (event === undefined && typeof activeEventHolidayOverride === 'boolean') {
    return activeEventHolidayOverride;
  }
  const localPref = readLocalHolidayPreference();
  if (localPref !== null) return localPref;
  return isDecemberNow();
}

/** Hook réactif pour connaître l'état courant du Mode « Temps des Fêtes ». */
export function useHolidayMode(event?: EventSettings | null): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => isHolidayModeEnabled(event));

  useEffect(() => {
    if (event) {
      const evVal = typeof event.extraData?.holidayMode === 'boolean' ? event.extraData.holidayMode : undefined;
      setActiveEventHolidayMode(evVal);
    }
    const sync = () => setEnabled(isHolidayModeEnabled(event));
    sync();
    window.addEventListener(HOLIDAY_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HOLIDAY_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [event]);

  return enabled;
}
