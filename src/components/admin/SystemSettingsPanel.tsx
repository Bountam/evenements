import React, { useEffect, useState } from 'react';
import { Download, Laptop, Moon, RotateCcw, Snowflake, Sparkles, Sun } from 'lucide-react';
import type { EventSettings } from '../../types';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import {
  HOLIDAY_CHANGE_EVENT,
  isDecemberNow,
  readLocalHolidayPreference,
  useHolidayMode,
  writeLocalHolidayPreference
} from '../../utils/holidayTheme';
import { isHolidayChaseEnabled, triggerHolidayChase } from '../../utils/holidayChase';
import { getCompanionEndpoint } from '../../utils/sqliteBackup';
import { fetchKioskSystemStatus } from '../../services/kioskSystemService';
import Badge, { type BadgeTone } from '../shared/Badge';
import Button from '../shared/Button';
import Card from '../shared/Card';
import { showToast } from '../shared/Toast';
import { SystemUpdatePanel } from '../shared/UpdateModal';
import KioskSystemPanel from './KioskSystemPanel';

export interface SystemSettingsPanelProps {
  event?: EventSettings | null;
  onSaveEvent?: (updated: EventSettings) => Promise<void>;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  currentVersion: string;
  availableRelease: ReleaseUpdateInfo | null;
  isCheckingUpdate: boolean;
  onCheckUpdates: () => void;
  isUpdateBlocked: boolean;
  onPostponeUpdate: () => void;
  onIgnoreUpdate: () => void;
  onTriggerUpdate: () => void;
  isX40AutoUpdate?: boolean;
  isUpdatingX40?: boolean;
  onOpenPublicWindow?: () => void;
}

export default function SystemSettingsPanel({
  event = null,
  onSaveEvent,
  isLightTheme,
  onToggleTheme,
  currentVersion,
  availableRelease,
  isCheckingUpdate,
  onCheckUpdates,
  isUpdateBlocked,
  onPostponeUpdate,
  onIgnoreUpdate,
  onTriggerUpdate,
  isX40AutoUpdate = false,
  isUpdatingX40 = false,
  onOpenPublicWindow
}: SystemSettingsPanelProps) {
  const holidayEnabled = useHolidayMode(event);
  const [localHolidayPref, setLocalHolidayPref] = useState<boolean | null>(() => readLocalHolidayPreference());
  const [kioskSystemAvailable, setKioskSystemAvailable] = useState(false);

  useEffect(() => {
    const syncLocalPref = () => setLocalHolidayPref(readLocalHolidayPreference());
    syncLocalPref();
    window.addEventListener(HOLIDAY_CHANGE_EVENT, syncLocalPref);
    window.addEventListener('storage', syncLocalPref);
    return () => {
      window.removeEventListener(HOLIDAY_CHANGE_EVENT, syncLocalPref);
      window.removeEventListener('storage', syncLocalPref);
    };
  }, []);

  useEffect(() => {
    if (!getCompanionEndpoint()) return;
    let active = true;
    void fetchKioskSystemStatus().then((st) => {
      if (active) setKioskSystemAvailable(Boolean(st.available));
    });
    return () => {
      active = false;
    };
  }, []);

  const hasExplicitHolidaySetting =
    typeof event?.extraData?.holidayMode === 'boolean' || localHolidayPref !== null;
  const holidayChaseEnabled = isHolidayChaseEnabled(event);

  const holidayBadge: { tone: BadgeTone; label: string } = !hasExplicitHolidaySetting
    ? { tone: holidayEnabled ? 'primary' : 'neutral', label: 'Automatique (déc.)' }
    : holidayEnabled
      ? { tone: 'primary', label: 'Activé' }
      : { tone: 'neutral', label: 'Désactivé' };

  const handleSetHolidayMode = async (next: boolean) => {
    writeLocalHolidayPreference(next);
    setLocalHolidayPref(next);
    if (event && onSaveEvent) {
      await onSaveEvent({
        ...event,
        extraData: {
          ...(event.extraData || {}),
          holidayMode: next
        }
      });
    }
    showToast(
      next ? 'Mode Temps des Fêtes activé.' : 'Mode Temps des Fêtes désactivé.',
      'success'
    );
  };

  const handleResetHolidayAuto = async () => {
    writeLocalHolidayPreference(null);
    setLocalHolidayPref(null);
    if (event && onSaveEvent) {
      const nextExtra = { ...(event.extraData || {}) };
      delete nextExtra.holidayMode;
      await onSaveEvent({
        ...event,
        extraData: nextExtra
      });
    }
    showToast(
      isDecemberNow()
        ? 'Mode automatique rétabli (actif en décembre).'
        : 'Mode automatique rétabli (décembre).',
      'success'
    );
  };

  const handleToggleHolidayChase = async (next: boolean) => {
    if (!event || !onSaveEvent) return;
    await onSaveEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        holidayChaseEnabled: next
      }
    });
    showToast(
      next ? "Poursuite activée sur l'Écran Public." : "Poursuite désactivée sur l'Écran Public.",
      'success'
    );
  };

  return (
    <div className="@container space-y-4">
      {/* 1. Apparence & Temps des Fêtes */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
            {isLightTheme ? (
              <Sun size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            ) : (
              <Moon size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            )}
            <span>Apparence & Temps des Fêtes</span>
          </h3>

          <div
            role="group"
            aria-label="Thème de l'interface"
            className="inline-flex items-center gap-1 p-1 rounded-xl [--radius-outer:0.75rem] [--radius-pad:0.25rem] bg-app-surface-subtle border border-app-card-border"
          >
            <button
              type="button"
              aria-pressed={isLightTheme}
              onClick={() => {
                if (!isLightTheme) onToggleTheme();
              }}
              className={`min-h-9 px-3 rounded-concentric text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                isLightTheme
                  ? 'bg-app-card text-app-text border border-app-card-border shadow-xs'
                  : 'text-app-text-muted hover:text-app-text border border-transparent'
              }`}
            >
              <Sun size={14} aria-hidden="true" />
              <span>Thème clair</span>
            </button>
            <button
              type="button"
              aria-pressed={!isLightTheme}
              onClick={() => {
                if (isLightTheme) onToggleTheme();
              }}
              className={`min-h-9 px-3 rounded-concentric text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                !isLightTheme
                  ? 'bg-app-card text-app-text border border-app-card-border shadow-xs'
                  : 'text-app-text-muted hover:text-app-text border border-transparent'
              }`}
            >
              <Moon size={14} aria-hidden="true" />
              <span>Thème sombre</span>
            </button>
          </div>
        </div>

        <div
          className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2.5"
          title="Habillage hivernal synchronisé entre le poste hôte, les tablettes et l'Écran Public (actif par défaut en décembre)"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Snowflake size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <span className="font-display font-bold text-sm text-app-text">Mode Temps des Fêtes</span>
            <Badge tone={holidayBadge.tone}>{holidayBadge.label}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className={`rounded-lg ${
                hasExplicitHolidaySetting && holidayEnabled
                  ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                  : ''
              }`}
              aria-pressed={hasExplicitHolidaySetting && holidayEnabled}
              onClick={() => void handleSetHolidayMode(true)}
            >
              <span>Activer</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className={`rounded-lg ${
                hasExplicitHolidaySetting && !holidayEnabled
                  ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                  : ''
              }`}
              aria-pressed={hasExplicitHolidaySetting && !holidayEnabled}
              onClick={() => void handleSetHolidayMode(false)}
            >
              <span>Désactiver</span>
            </Button>
            {hasExplicitHolidaySetting && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="rounded-lg"
                title="Revenir au déclenchement automatique en décembre"
                onClick={() => void handleResetHolidayAuto()}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Automatique</span>
              </Button>
            )}
          </div>
        </div>

        {holidayEnabled && event && onSaveEvent && (
          <div
            className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2.5"
            title="Passage animé du Grinch et du Père Noël au bas de l'Écran Public"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Sparkles size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span className="font-display font-bold text-sm text-app-text">Poursuite Écran Public</span>
              <Badge tone={holidayChaseEnabled ? 'primary' : 'neutral'}>
                {holidayChaseEnabled ? 'Activée' : 'Désactivée'}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="rounded-lg"
                onClick={() => void handleToggleHolidayChase(!holidayChaseEnabled)}
              >
                <span>{holidayChaseEnabled ? 'Désactiver' : 'Activer'}</span>
              </Button>
              {holidayChaseEnabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="subtle"
                  className="rounded-lg"
                  onClick={() => {
                    triggerHolidayChase(event.id);
                    showToast("Animation lancée sur l'Écran Public.", 'success');
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Tester l'animation</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* 2. Mises à jour */}
      <Card padding="md" className="space-y-3">
        <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
          <Download size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
          <span>Mises à jour</span>
        </h3>

        <SystemUpdatePanel
          release={availableRelease}
          currentVersion={currentVersion}
          isCheckingUpdate={isCheckingUpdate}
          onCheckUpdates={onCheckUpdates}
          isBlocked={isUpdateBlocked}
          onPostpone={onPostponeUpdate}
          onIgnore={onIgnoreUpdate}
          onTriggerUpdate={onTriggerUpdate}
          isX40AutoUpdate={isX40AutoUpdate}
          isUpdatingX40={isUpdatingX40}
        />
      </Card>

      {/* 3. Poste Kiosque X40 (affiché uniquement lorsque le compagnon Linux X40 répond) */}
      {kioskSystemAvailable && (
        <section className="space-y-3" aria-label="Poste Kiosque X40">
          <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2 px-1">
            <Laptop size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <span>Poste Kiosque X40</span>
          </h3>
          <KioskSystemPanel
            onOpenPublicWindow={onOpenPublicWindow}
            isUpdateBlocked={isUpdateBlocked}
          />
        </section>
      )}
    </div>
  );
}
