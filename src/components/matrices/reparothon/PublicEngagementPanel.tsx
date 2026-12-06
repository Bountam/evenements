import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BatteryCharging,
  Car,
  Clock,
  Globe,
  Laptop,
  Leaf,
  Recycle,
  Smartphone,
  Target,
  Terminal,
  Zap
} from 'lucide-react';
import type {
  EventSettings,
  PublicDisplayConfig,
  PublicDisplaySlideId,
  RepairTicket,
  RestartersHistoricalStats
} from '../../../types';
import { db } from '../../../db';
import {
  getCachedRestartersHistory,
  onRestartersHistoryChange
} from '../../../services/restartersService';
import {
  CO2E_AVOIDED_FACTORS_KG,
  ORDS_DEFAULT_WEIGHT_KG,
  computeCo2Equivalences
} from '../../../utils/impactReport';
import { DoughnutChart } from '../../shared/LazyCharts';

export const DEFAULT_PUBLIC_DISPLAY_CONFIG: PublicDisplayConfig = {
  autoRotate: true,
  pinnedSlide: null,
  showHistoryBanner: true,
  showChallengeBar: true,
  dailyTargetDevices: 15
};

export function resolvePublicDisplayConfig(event: EventSettings): PublicDisplayConfig {
  const raw = event.extraData?.publicDisplayConfig;
  if (!raw || typeof raw !== 'object') return DEFAULT_PUBLIC_DISPLAY_CONFIG;
  const pinned =
    raw.pinnedSlide === 'status' ||
    raw.pinnedSlide === 'equivalences' ||
    raw.pinnedSlide === 'highlights' ||
    raw.pinnedSlide === 'history'
      ? raw.pinnedSlide
      : null;
  const target = Number(raw.dailyTargetDevices);
  return {
    autoRotate: raw.autoRotate !== false,
    pinnedSlide: pinned,
    showHistoryBanner: raw.showHistoryBanner !== false,
    showChallengeBar: raw.showChallengeBar !== false,
    dailyTargetDevices: Number.isFinite(target) && target >= 1 ? Math.round(target) : 15
  };
}

export const PUBLIC_SLIDE_ORDER: readonly { id: PublicDisplaySlideId; label: string }[] = [
  { id: 'status', label: 'Statuts' },
  { id: 'equivalences', label: 'Équivalences CO2e' },
  { id: 'highlights', label: 'Palmarès du jour' },
  { id: 'history', label: 'Depuis 2015' }
];

interface PublicEngagementPanelProps {
  event: EventSettings;
  tickets: RepairTicket[];
  doughnutData: any;
  co2SavedKg: number;
  weightSavedKg: number;
  savedCount: number;
  linuxCount: number;
}

export default function PublicEngagementPanel({
  event,
  tickets,
  doughnutData,
  co2SavedKg,
  weightSavedKg,
  savedCount,
  linuxCount
}: PublicEngagementPanelProps) {
  const config = useMemo(() => resolvePublicDisplayConfig(event), [event]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [historyCache, setHistoryCache] = useState<RestartersHistoricalStats | null>(() =>
    getCachedRestartersHistory()
  );
  const [localCumulative, setLocalCumulative] = useState<{ devices: number; co2Kg: number }>({
    devices: 0,
    co2Kg: 0
  });

  useEffect(() => {
    setHistoryCache(getCachedRestartersHistory());
    return onRestartersHistoryChange((stats) => setHistoryCache(stats));
  }, []);

  useEffect(() => {
    let cancelled = false;
    db.tickets
      .toArray()
      .then((all) => {
        if (cancelled) return;
        const pastSaved = all.filter((t) => t.eventId !== event.id && t.status === 'repare');
        const co2 = Math.round(
          pastSaved.reduce((s, t) => s + (CO2E_AVOIDED_FACTORS_KG[t.objectCategory] ?? 45), 0)
        );
        setLocalCumulative({ devices: pastSaved.length, co2Kg: co2 });
      })
      .catch(() => {
        // Ignorer
      });
    return () => {
      cancelled = true;
    };
  }, [event.id, savedCount]);

  useEffect(() => {
    if (config.pinnedSlide !== null || !config.autoRotate) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % PUBLIC_SLIDE_ORDER.length);
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [config.autoRotate, config.pinnedSlide]);

  const activeSlideId: PublicDisplaySlideId =
    config.pinnedSlide ?? PUBLIC_SLIDE_ORDER[slideIndex % PUBLIC_SLIDE_ORDER.length].id;

  const eq = useMemo(() => computeCo2Equivalences(co2SavedKg), [co2SavedKg]);

  const highlights = useMemo(() => {
    const saved = tickets.filter((t) => t.status === 'repare');
    const byCat = { laptop: 0, pc_tour: 0, cellulaire: 0, tablette: 0, autre: 0 };
    const actionCounts = new Map<string, number>();
    let fastestMin: number | null = null;
    let totalRepairMin = 0;
    let timedCount = 0;

    for (const t of saved) {
      if (t.objectCategory in byCat) {
        byCat[t.objectCategory as keyof typeof byCat]++;
      } else {
        byCat.autre++;
      }
      const start = t.extraData?.serviceStartedAt;
      const end = t.extraData?.completedAt;
      if (typeof start === 'number' && typeof end === 'number' && end >= start) {
        const mins = Math.max(1, Math.round((end - start) / 60_000));
        totalRepairMin += mins;
        timedCount++;
        if (fastestMin === null || mins < fastestMin) fastestMin = mins;
      }
      if (Array.isArray(t.extraData?.actionsPerformed)) {
        for (const act of t.extraData.actionsPerformed) {
          if (typeof act === 'string' && act.trim()) {
            actionCounts.set(act, (actionCounts.get(act) || 0) + 1);
          }
        }
      }
    }

    const topActions = Array.from(actionCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    return {
      byCat,
      topActions,
      fastestMin,
      avgMin: timedCount > 0 ? Math.round(totalRepairMin / timedCount) : null
    };
  }, [tickets]);

  const cumulativeDevices =
    (historyCache ? historyCache.fixedDevices : localCumulative.devices) + savedCount;
  const cumulativeCo2Kg =
    (historyCache ? historyCache.co2TotalKg : localCumulative.co2Kg) + co2SavedKg;
  const cumulativeWasteKg = Number(
    ((historyCache ? historyCache.wasteTotalKg : 0) +
      tickets
        .filter((t) => t.status === 'repare')
        .reduce(
          (sum, t) =>
            sum + (t.weightKg > 0 ? t.weightKg : ORDS_DEFAULT_WEIGHT_KG[t.objectCategory] ?? 1.5),
          0
        )).toFixed(1)
  );

  return (
    <div
      data-testid="public-engagement-carousel"
      className="bg-app-card border border-app-card-border p-5 rounded-2xl shadow-lg flex flex-col justify-between gap-4 h-full min-h-80"
    >
      <div className="flex items-center justify-between gap-2 border-b border-app-card-border pb-2">
        <span className="text-xs font-display font-bold uppercase tracking-wide text-app-primary-ink">
          {PUBLIC_SLIDE_ORDER.find((s) => s.id === activeSlideId)?.label}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          {PUBLIC_SLIDE_ORDER.map((s) => (
            <span
              key={s.id}
              className={`h-2 rounded-full transition-colors ${
                s.id === activeSlideId ? 'w-5 bg-primary' : 'w-2 bg-app-card-border'
              }`}
            />
          ))}
        </span>
      </div>

      <div className="flex-1 flex flex-col justify-center min-h-60">
        <AnimatePresence mode="wait" initial={false}>
          {activeSlideId === 'status' && (
            <motion.div
              key="status"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="max-h-72 aspect-square mx-auto w-full flex items-center justify-center"
            >
              <DoughnutChart data={doughnutData} title="Statut des diagnostics" />
            </motion.div>
          )}

          {activeSlideId === 'equivalences' && (
            <motion.div
              key="equivalences"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="space-y-3 tabular-nums"
            >
              <div className="p-3 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-center">
                <span className="text-micro font-bold uppercase text-app-primary-ink block">
                  Empreinte carbone évitée aujourd’hui
                </span>
                <strong className="text-3xl font-display font-extrabold text-app-primary-ink">
                  {co2SavedKg} kg CO2e
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                  <Car size={16} className="text-app-primary-ink mb-1" aria-hidden="true" />
                  <strong className="text-lg font-display text-app-text block">
                    {eq.carKm} km
                  </strong>
                  <span className="text-micro text-app-text-muted">en voiture évités</span>
                </div>
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                  <Leaf size={16} className="text-app-primary-ink mb-1" aria-hidden="true" />
                  <strong className="text-lg font-display text-app-text block">
                    {eq.mtlQuebecRoundTrips} A/R
                  </strong>
                  <span className="text-micro text-app-text-muted">Montréal – Québec</span>
                </div>
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                  <BatteryCharging size={16} className="text-app-primary-ink mb-1" aria-hidden="true" />
                  <strong className="text-lg font-display text-app-text block">
                    {eq.phoneCharges.toLocaleString('fr-CA')}
                  </strong>
                  <span className="text-micro text-app-text-muted">charges de cellulaire</span>
                </div>
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                  <Recycle size={16} className="text-app-primary-ink mb-1" aria-hidden="true" />
                  <strong className="text-lg font-display text-app-text block">
                    {weightSavedKg.toFixed(1)} kg
                  </strong>
                  <span className="text-micro text-app-text-muted">déchets évités</span>
                </div>
              </div>
            </motion.div>
          )}

          {activeSlideId === 'highlights' && (
            <motion.div
              key="highlights"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="space-y-3 tabular-nums text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center gap-2">
                  <Laptop size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-app-text">{highlights.byCat.laptop + highlights.byCat.pc_tour}</strong>{' '}
                    ordis sauvés
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center gap-2">
                  <Smartphone size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-app-text">{highlights.byCat.cellulaire + highlights.byCat.tablette}</strong>{' '}
                    mobiles/tablettes
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center gap-2">
                  <Clock size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                  <span>
                    Moyenne{' '}
                    <strong className="text-app-text">
                      {highlights.avgMin !== null ? `${highlights.avgMin} min` : '—'}
                    </strong>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center gap-2">
                  <Terminal size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-app-text">{linuxCount}</strong> Linux
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-1.5">
                <span className="text-micro font-bold uppercase text-app-text-muted block">
                  Interventions phares du jour
                </span>
                {highlights.topActions.length === 0 ? (
                  <p className="text-xs text-app-text-muted">
                    Les premiers diagnostics réussis s’afficheront ici en direct.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {highlights.topActions.map(([act, count]) => (
                      <li key={act} className="flex items-center justify-between gap-2">
                        <span className="text-app-text truncate">{act}</span>
                        <span className="font-bold text-app-primary-ink shrink-0">{count}×</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          )}

          {activeSlideId === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="space-y-3 tabular-nums"
            >
              <div className="p-3.5 rounded-xl bg-app-primary-soft border border-app-primary-soft-border space-y-1 text-center">
                <span className="text-micro font-bold uppercase text-app-primary-ink inline-flex items-center gap-1.5">
                  <Globe size={13} aria-hidden="true" />
                  <span>
                    {historyCache ? 'Insertech × Restarters depuis 2015' : 'Cumul atelier Insertech'}
                  </span>
                </span>
                <strong className="text-3xl font-display font-extrabold text-app-primary-ink block">
                  {cumulativeDevices.toLocaleString('fr-CA')} appareils sauvés
                </strong>
                <span className="text-xs text-app-primary-ink block">
                  dont {savedCount} aujourd’hui en direct
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border text-center">
                  <span className="text-micro text-app-text-muted block">CO2e évité cumulé</span>
                  <strong className="text-lg font-display text-app-text">
                    {cumulativeCo2Kg >= 1000
                      ? `${(cumulativeCo2Kg / 1000).toFixed(1)} t`
                      : `${cumulativeCo2Kg} kg`}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border text-center">
                  <span className="text-micro text-app-text-muted block">
                    {historyCache ? 'Poids détourné' : 'Événements'}
                  </span>
                  <strong className="text-lg font-display text-app-text">
                    {historyCache
                      ? `${cumulativeWasteKg} kg`
                      : 'Cache hors-ligne prêt'}
                  </strong>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

interface PublicEngagementBannerProps {
  event: EventSettings;
  tickets: RepairTicket[];
  co2SavedKg: number;
  savedCount: number;
  linuxCount: number;
}

export function PublicEngagementBanner({
  event,
  tickets,
  co2SavedKg,
  savedCount,
  linuxCount
}: PublicEngagementBannerProps) {
  const config = useMemo(() => resolvePublicDisplayConfig(event), [event]);
  const [historyCache, setHistoryCache] = useState<RestartersHistoricalStats | null>(() =>
    getCachedRestartersHistory()
  );

  useEffect(() => {
    setHistoryCache(getCachedRestartersHistory());
    return onRestartersHistoryChange((stats) => setHistoryCache(stats));
  }, []);

  if (!config.showChallengeBar && !config.showHistoryBanner) return null;

  const fastestMinutes = tickets
    .filter((t) => t.status === 'repare')
    .reduce<number | null>((best, t) => {
      const s = t.extraData?.serviceStartedAt;
      const e = t.extraData?.completedAt;
      if (typeof s === 'number' && typeof e === 'number' && e >= s) {
        const mins = Math.max(1, Math.round((e - s) / 60_000));
        return best === null || mins < best ? mins : best;
      }
      return best;
    }, null);

  const pct = Math.min(100, Math.round((savedCount / Math.max(1, config.dailyTargetDevices)) * 100));
  const totalHistoricalDevices = (historyCache?.fixedDevices || 0) + savedCount;
  const totalHistoricalCo2 = (historyCache?.co2TotalKg || 0) + co2SavedKg;

  return (
    <div
      data-testid="public-engagement-banner"
      className="bg-app-card border border-app-card-border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 tabular-nums"
    >
      {config.showChallengeBar && (
        <div className="flex-1 min-w-64 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-app-text inline-flex items-center gap-1.5">
              <Target size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Défi du jour : {savedCount} / {config.dailyTargetDevices} appareils sauvés</span>
            </span>
            <span className="font-bold text-app-primary-ink">{pct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-app-surface-subtle overflow-hidden border border-app-card-border">
            <div
              className="h-full bg-primary rounded-full transition-transform duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border font-semibold text-app-text inline-flex items-center gap-1.5">
          <Leaf size={14} className="text-app-primary-ink" aria-hidden="true" />
          <span>{co2SavedKg} kg CO2e évités</span>
        </span>

        {fastestMinutes !== null && (
          <span className="px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border font-semibold text-app-text inline-flex items-center gap-1.5">
            <Zap size={14} className="text-warning" aria-hidden="true" />
            <span>Record du jour : {fastestMinutes} min</span>
          </span>
        )}

        {linuxCount > 0 && (
          <span className="px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border font-semibold text-app-text inline-flex items-center gap-1.5">
            <Terminal size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>{linuxCount} migration(s) Linux</span>
          </span>
        )}

        {config.showHistoryBanner && historyCache && (
          <span
            data-testid="public-history-pill"
            className="px-3 py-1.5 rounded-xl bg-app-primary-soft border border-app-primary-soft-border font-bold text-app-primary-ink inline-flex items-center gap-1.5"
          >
            <Award size={14} aria-hidden="true" />
            <span>
              Depuis 2015 : {totalHistoricalDevices.toLocaleString('fr-CA')} appareils •{' '}
              {totalHistoricalCo2 >= 1000
                ? `${(totalHistoricalCo2 / 1000).toFixed(1)} t`
                : `${totalHistoricalCo2} kg`}{' '}
              CO2e
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
