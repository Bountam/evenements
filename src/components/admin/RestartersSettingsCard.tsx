import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Globe, RefreshCw, Save, Wifi } from 'lucide-react';
import type { RestartersHistoricalStats } from '../../types';
import {
  DEFAULT_RESTARTERS_GROUP_ID,
  getCachedRestartersHistory,
  getRestartersApiToken,
  getRestartersGroupId,
  isRestartersWriteRelayAvailable,
  onRestartersHistoryChange,
  setRestartersApiToken,
  setRestartersGroupId,
  syncRestartersHistoricalStats,
  testRestartersConnection
} from '../../services/restartersService';
import Badge from '../shared/Badge';
import Button from '../shared/Button';
import Card from '../shared/Card';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

export default function RestartersSettingsCard() {
  const [groupIdInput, setGroupIdInput] = useState(() => String(getRestartersGroupId()));
  const [tokenInput, setTokenInput] = useState(() => getRestartersApiToken());
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [history, setHistory] = useState<RestartersHistoricalStats | null>(() =>
    getCachedRestartersHistory()
  );

  const relayReady = isRestartersWriteRelayAvailable();

  useEffect(() => {
    const unsub = onRestartersHistoryChange((stats) => setHistory(stats));
    return () => unsub();
  }, []);

  const parsedGroupId = () => {
    const n = parseInt(groupIdInput.trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_RESTARTERS_GROUP_ID;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const gid = parsedGroupId();
    setRestartersGroupId(gid);
    setGroupIdInput(String(gid));
    setRestartersApiToken(tokenInput);
    showToast('Paramètres Restarters.net enregistrés sur ce PC.', 'success');
  };

  const handleTest = async () => {
    const gid = parsedGroupId();
    setRestartersGroupId(gid);
    setRestartersApiToken(tokenInput);
    setTesting(true);
    setTestFeedback(null);
    try {
      const res = await testRestartersConnection(gid);
      setTestFeedback({ ok: res.ok, message: res.message });
      showToast(res.message, res.ok ? 'success' : 'warning');
    } finally {
      setTesting(false);
    }
  };

  const handleSyncHistory = async () => {
    const gid = parsedGroupId();
    setRestartersGroupId(gid);
    setSyncingHistory(true);
    setSyncProgress({ done: 0, total: 0 });
    try {
      const stats = await syncRestartersHistoricalStats(gid, (done, total) => {
        setSyncProgress({ done, total });
      });
      setHistory(stats);
      showToast(
        `Historique #${gid} synchronisé (${stats.fixedDevices} appareils réparés sur ${stats.activeEvents} événements).`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur réseau';
      showToast(`Impossible de synchroniser l'historique Restarters.net : ${msg}`, 'error');
    } finally {
      setSyncingHistory(false);
    }
  };

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
            <Globe size={16} className="text-app-primary-ink" aria-hidden="true" />
            <span>Restarters.net & Open Repair Data (ORDS)</span>
          </h3>
          <p className="text-xs text-app-text-muted mt-0.5">
            Synchronisez l’historique Insertech (groupe #29) hors-ligne et préparez la publication vers le Fixometer.
          </p>
        </div>
        <Badge tone={relayReady && tokenInput.trim() ? 'success' : 'info'}>
          <Wifi size={12} aria-hidden="true" />
          <span>
            {tokenInput.trim()
              ? relayReady
                ? 'Publication prête'
                : 'Relais PC requis'
              : 'Mode lecture / simulation'}
          </span>
        </Badge>
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label htmlFor="restarters-group-id" className={fieldLabelClass}>
              ID du groupe
            </label>
            <div className="flex gap-1.5">
              <input
                id="restarters-group-id"
                type="number"
                min={1}
                value={groupIdInput}
                onChange={(e) => setGroupIdInput(e.target.value)}
                className={`${fieldInputClass} flex-1 min-w-0`}
              />
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => setGroupIdInput(String(DEFAULT_RESTARTERS_GROUP_ID))}
              >
                #29
              </Button>
            </div>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="restarters-api-token" className={fieldLabelClass}>
              Jeton API Restarters (api_token — PC hôte uniquement)
            </label>
            <div className="flex gap-1.5">
              <input
                id="restarters-api-token"
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Laisser vide en attendant votre jeton"
                autoComplete="off"
                className={`${fieldInputClass} flex-1 min-w-0`}
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? 'Masquer le jeton' : 'Afficher le jeton'}
              >
                {showToken ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </Button>
            </div>
          </div>
        </div>

        {!tokenInput.trim() && (
          <p className="text-xs text-app-text-muted bg-app-surface-subtle border border-app-card-border rounded-xl px-3 py-2">
            En attente du jeton ? L’import d’événements, la synchronisation de l’historique #29, les exports ORDS v0.3 et le mode Simulation fonctionnent déjà sans jeton.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" size="sm">
            <Save size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>Enregistrer</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleTest()}
            disabled={testing}
          >
            <CheckCircle2 size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>{testing ? 'Vérification…' : 'Tester la connexion'}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="btn-sync-restarters-history"
            onClick={() => void handleSyncHistory()}
            disabled={syncingHistory}
          >
            <RefreshCw size={14} className={syncingHistory ? 'animate-spin' : ''} aria-hidden="true" />
            <span>
              {syncingHistory && syncProgress
                ? `Synchro (${syncProgress.done}/${syncProgress.total || '?'})…`
                : `Synchroniser l’historique #${parsedGroupId()} (hors-ligne)`}
            </span>
          </Button>
        </div>
      </form>

      {testFeedback && (
        <div
          role="status"
          className={`text-xs px-3 py-2 rounded-xl border ${
            testFeedback.ok
              ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
              : 'bg-warning/10 border-warning/30 text-warning'
          }`}
        >
          {testFeedback.message}
        </div>
      )}

      {history && (
        <div
          data-testid="restarters-history-cache-summary"
          className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
        >
          <div className="space-y-0.5">
            <span className="font-bold text-app-text block">
              Cache local #{history.groupId} • {history.groupName}
            </span>
            <span className="text-app-text-muted">
              {history.fixedDevices} appareils réparés · {history.co2TotalKg} kg CO2e · {history.wasteTotalKg} kg détournés · {history.activeEvents}/{history.totalEvents} événements actifs
            </span>
          </div>
          <span className="text-micro text-app-text-muted">
            Mis à jour le {new Date(history.fetchedAt).toLocaleDateString('fr-CA')}
          </span>
        </div>
      )}
    </Card>
  );
}
