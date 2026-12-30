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
  const hasToken = Boolean(tokenInput.trim());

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

  const statusTooltip = hasToken
    ? relayReady
      ? 'Jeton configuré et relais PC actif : publication directe prête vers le Fixometer.'
      : 'Le lanceur PC (.exe) est requis pour relayer la publication authentifiée.'
    : 'Sans jeton API : import d’événements, historique #29, exports ORDS v0.3 et simulation fonctionnent déjà.';

  return (
    <Card padding="md" className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display font-bold text-base text-app-text text-balance flex items-center gap-2">
          <Globe size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
          <span>Restarters.net &amp; Open Repair Data (ORDS)</span>
        </h3>
        <Badge tone={relayReady && hasToken ? 'success' : 'info'} title={statusTooltip}>
          <Wifi size={12} aria-hidden="true" />
          <span>
            {hasToken
              ? relayReady
                ? 'Publication prête'
                : 'Relais PC requis'
              : 'Simulation'}
          </span>
        </Badge>
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 @md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="restarters-group-id"
              className={fieldLabelClass}
              title="Identifiant du groupe sur Restarters.net (29 pour Insertech Montréal)"
            >
              ID du groupe
            </label>
            <div className="flex gap-1.5">
              <input
                id="restarters-group-id"
                type="number"
                min={1}
                value={groupIdInput}
                onChange={(e) => setGroupIdInput(e.target.value)}
                title="Identifiant du groupe sur Restarters.net (29 pour Insertech Montréal)"
                className={`${fieldInputClass} flex-1 min-w-0`}
              />
              <Button
                type="button"
                variant="subtle"
                size="sm"
                title="Réinitialiser sur le groupe Insertech (#29)"
                onClick={() => setGroupIdInput(String(DEFAULT_RESTARTERS_GROUP_ID))}
              >
                #29
              </Button>
            </div>
          </div>

          <div className="@md:col-span-2 space-y-1">
            <label
              htmlFor="restarters-api-token"
              className={fieldLabelClass}
              title="Jeton personnel api_token conservé uniquement sur ce PC hôte pour publier sur Restarters.net. Facultatif pour la lecture, l’historique et la simulation."
            >
              Jeton API Restarters
            </label>
            <div className="flex gap-1.5">
              <input
                id="restarters-api-token"
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Optionnel (simulation active sans jeton)"
                title="Jeton personnel api_token conservé localement sur ce PC hôte uniquement"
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

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" size="sm">
            <Save size={14} className="text-app-primary-ink" aria-hidden="true" />
            <span>Enregistrer</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            title="Vérifier l’accès à l’API Restarters.net pour ce groupe"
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
            title="Télécharge et met en cache hors-ligne les statistiques cumulatives du groupe"
            onClick={() => void handleSyncHistory()}
            disabled={syncingHistory}
          >
            <RefreshCw size={14} className={syncingHistory ? 'animate-spin' : ''} aria-hidden="true" />
            <span>
              {syncingHistory && syncProgress
                ? `Synchro (${syncProgress.done}/${syncProgress.total || '?'})…`
                : `Synchroniser l’historique #${parsedGroupId()}`}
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
              : 'bg-warning-soft border-warning-border text-warning'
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
