import React, { useCallback, useEffect, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Check,
  Download,
  Laptop,
  Lock,
  Monitor,
  MonitorUp,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  applyKioskDisplayMode,
  connectKioskWifi,
  disconnectKioskWifi,
  fetchKioskSystemStatus,
  fetchKioskUpdateStatus,
  scanKioskWifi,
  triggerKioskPower,
  triggerKioskUpdate,
  updateKioskAudio,
  type KioskDisplayMode,
  type KioskSystemStatus,
  type KioskUpdateStatus,
  type KioskWifiNetwork
} from '../../services/kioskSystemService';
import { sauvegarderMaintenant } from '../../utils/sqliteBackup';
import Badge from '../shared/Badge';
import Button from '../shared/Button';
import Card from '../shared/Card';
import { confirmDialog } from '../shared/ConfirmDialog';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';
import { showToast } from '../shared/Toast';

interface KioskSystemPanelProps {
  onOpenPublicWindow?: () => void;
  isUpdateBlocked?: boolean;
}

export default function KioskSystemPanel({ onOpenPublicWindow, isUpdateBlocked = false }: KioskSystemPanelProps) {
  const [status, setStatus] = useState<KioskSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [networks, setNetworks] = useState<KioskWifiNetwork[]>([]);
  const [scanningWifi, setScanningWifi] = useState(false);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState('');
  const [connectingWifi, setConnectingWifi] = useState(false);
  const [busyDisplay, setBusyDisplay] = useState(false);
  const [busyAudio, setBusyAudio] = useState(false);
  const [busyUpdate, setBusyUpdate] = useState(false);
  const [volumeDraft, setVolumeDraft] = useState<number>(80);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchKioskSystemStatus();
      setStatus(next);
      if (typeof next.audio?.volumePct === 'number') {
        setVolumeDraft(Math.min(100, Math.max(0, next.audio.volumePct)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleScanWifi = async () => {
    setScanningWifi(true);
    try {
      const res = await scanKioskWifi();
      if (!res.ok) {
        showToast(res.error || 'Impossible de rechercher les réseaux Wi-Fi.', 'error');
        return;
      }
      setNetworks(res.networks);
      if (res.networks.length === 0) {
        showToast('Aucun réseau Wi-Fi détecté.', 'info');
      }
    } finally {
      setScanningWifi(false);
    }
  };

  const handleConnectWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSsid) return;
    setConnectingWifi(true);
    try {
      const res = await connectKioskWifi(selectedSsid, wifiPassword);
      if (!res.ok) {
        showToast(res.error || 'Échec de connexion Wi-Fi.', 'error');
        return;
      }
      showToast(`Connecté au réseau ${selectedSsid}.`, 'success');
      setSelectedSsid(null);
      setWifiPassword('');
      await refreshStatus();
    } finally {
      setConnectingWifi(false);
    }
  };

  const handleDisconnectWifi = async () => {
    const res = await disconnectKioskWifi(status?.network?.activeWifiDevice || undefined);
    if (!res.ok) {
      showToast(res.error || 'Impossible de déconnecter le Wi-Fi.', 'error');
      return;
    }
    showToast('Wi-Fi déconnecté.', 'info');
    await refreshStatus();
  };

  const handleDisplayMode = async (mode: KioskDisplayMode) => {
    setBusyDisplay(true);
    try {
      const res = await applyKioskDisplayMode(mode);
      if (!res.ok) {
        showToast(res.error || "Impossible d'appliquer ce mode d'affichage.", 'error');
        return;
      }
      setStatus(res);
      const labels: Record<KioskDisplayMode, string> = {
        extend: 'Double écran étendu activé.',
        mirror: 'Affichage dupliqué activé.',
        internal: 'Écran du portable seul activé.',
        external: 'Écran externe (TV / HDMI) seul activé.'
      };
      showToast(labels[mode], 'success');
    } finally {
      setBusyDisplay(false);
    }
  };

  const handleAudioPatch = async (patch: { sink?: string; volumePct?: number; muted?: boolean }) => {
    setBusyAudio(true);
    try {
      const res = await updateKioskAudio(patch);
      if (!res.ok) {
        showToast(res.error || 'Impossible de modifier le réglage audio.', 'error');
        return;
      }
      setStatus(res);
      if (typeof res.audio?.volumePct === 'number') {
        setVolumeDraft(Math.min(100, Math.max(0, res.audio.volumePct)));
      }
    } finally {
      setBusyAudio(false);
    }
  };

  const isUpdaterRunning = Boolean(status?.updates?.running);

  useEffect(() => {
    if (!isUpdaterRunning) return;
    let active = true;
    const timer = window.setInterval(async () => {
      const next = await fetchKioskUpdateStatus();
      if (!active || !next) return;
      setStatus((prev) => (prev ? { ...prev, updates: next } : prev));
      if (!next.running) {
        if (next.needsReload) {
          showToast(`Version ${next.installedVersion} installée. Rechargez l'interface.`, 'success');
        } else if (next.state === 'rollback') {
          showToast(next.error || 'La mise à jour a échoué et la version précédente a été restaurée.', 'error');
        } else if (next.state === 'error') {
          showToast(next.error || 'Erreur lors de la mise à jour du poste X40.', 'error');
        } else if (next.state === 'staged' && next.stagedVersion) {
          showToast(`Version ${next.stagedVersion} prête pour le prochain démarrage.`, 'info');
        }
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isUpdaterRunning]);

  const applyUpdateStatus = (next: KioskUpdateStatus) => {
    setStatus((prev) => (prev ? { ...prev, updates: next } : prev));
  };

  const handleCheckUpdate = async () => {
    setBusyUpdate(true);
    try {
      const res = await triggerKioskUpdate('auto');
      if (!res.ok) {
        showToast(res.error || 'Impossible de vérifier les mises à jour.', 'error');
        return;
      }
      if (res.status) applyUpdateStatus({ ...res.status, running: true });
      showToast('Vérification des mises à jour lancée en arrière-plan.', 'info');
    } finally {
      setBusyUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (isUpdateBlocked) {
      showToast('Termine la session pour mettre à jour ce poste.', 'warning');
      return;
    }
    setBusyUpdate(true);
    try {
      await sauvegarderMaintenant();
      const res = await triggerKioskUpdate('manual');
      if (!res.ok) {
        showToast(res.error || "Impossible de démarrer l'installation.", 'error');
        return;
      }
      if (res.status) applyUpdateStatus({ ...res.status, running: true });
      showToast('Installation de la mise à jour X40 en cours…', 'info');
    } finally {
      setBusyUpdate(false);
    }
  };

  const handlePowerAction = async (action: 'reboot' | 'poweroff') => {
    const isOff = action === 'poweroff';
    const ok = await confirmDialog({
      title: isOff ? 'Éteindre le poste X40 ?' : 'Redémarrer le poste X40 ?',
      message: isOff
        ? 'La base de données locale sera sauvegardée avant la fermeture du poste.'
        : 'Le kiosque redémarrera automatiquement après quelques secondes.',
      confirmLabel: isOff ? 'Éteindre' : 'Redémarrer',
      tone: isOff ? 'destructive' : 'default'
    });
    if (!ok) return;

    await sauvegarderMaintenant();
    const res = await triggerKioskPower(action);
    if (!res.ok) {
      showToast(res.error || "Impossible d'envoyer la commande d'alimentation.", 'error');
      return;
    }
    showToast(isOff ? 'Extinction du poste en cours…' : 'Redémarrage du poste en cours…', 'info');
  };

  if (loading && !status) {
    return (
      <Card padding="md">
        <p className="text-sm text-app-text-muted">Chargement des réglages du poste X40…</p>
      </Card>
    );
  }

  if (!status?.available) {
    return (
      <Card padding="md">
        <p className="text-sm text-app-text-muted">
          Les commandes système locales (Wi-Fi, HDMI, audio PipeWire et alimentation) sont disponibles uniquement sur les serveurs hôtes Debian X40.
        </p>
      </Card>
    );
  }

  const net = status.network;
  const audio = status.audio;
  const displays = status.displays || [];
  const updates = status.updates;
  const BatteryIcon = status.onAcPower ? BatteryCharging : Battery;

  const updateBadge = (() => {
    if (!updates) return { tone: 'neutral' as const, label: 'Inconnu' };
    if (updates.running || updates.state === 'downloading' || updates.state === 'applying') {
      return { tone: 'warning' as const, label: updates.state === 'applying' ? 'Installation en cours…' : 'Mise à jour en cours…' };
    }
    if (updates.needsReload) return { tone: 'success' as const, label: `v${updates.installedVersion} installée` };
    if (updates.stagedVersion) return { tone: 'success' as const, label: `v${updates.stagedVersion} prête` };
    if (updates.state === 'rollback') return { tone: 'danger' as const, label: 'Restaurée (rollback)' };
    if (updates.state === 'error') return { tone: 'danger' as const, label: 'Erreur' };
    return { tone: 'neutral' as const, label: 'À jour' };
  })();

  return (
    <div className="@container space-y-4">
      {/* 1. État général du poste hôte X40 */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Laptop size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>État du poste X40</span>
            </h3>
            <p className="text-xs text-app-text-muted">
              Contrôles matériels directs sans quitter l'interface kiosque.
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void refreshStatus()} disabled={loading}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Actualiser</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.hostname && (
            <Badge tone="neutral">
              <Laptop size={13} aria-hidden="true" />
              <span>{status.hostname}</span>
            </Badge>
          )}
          <Badge tone={net?.ipAddress ? 'success' : 'warning'}>
            <Wifi size={13} aria-hidden="true" />
            <span>{net?.ipAddress || 'Aucune adresse IP'}</span>
          </Badge>
          {typeof status.batteryPct === 'number' && (
            <Badge tone={status.onAcPower ? 'success' : status.batteryPct <= 20 ? 'danger' : 'neutral'}>
              <BatteryIcon size={13} aria-hidden="true" />
              <span>
                {status.batteryPct}%{status.onAcPower ? ' (secteur)' : ''}
              </span>
            </Badge>
          )}
        </div>
      </Card>

      {/* 2. Wi-Fi (sélection du réseau du lieu ou du routeur dédié) */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Wifi size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>Réseau Wi-Fi</span>
            </h3>
            <p className="text-xs text-app-text-muted">
              {net?.activeSsid
                ? `Connecté à « ${net.activeSsid} ».`
                : 'Non connecté à un réseau Wi-Fi.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {net?.activeSsid && (
              <Button type="button" variant="ghost" size="sm" onClick={() => void handleDisconnectWifi()}>
                <WifiOff size={14} aria-hidden="true" />
                <span>Déconnecter</span>
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="btn-kiosk-wifi-scan"
              onClick={() => void handleScanWifi()}
              disabled={scanningWifi}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{scanningWifi ? 'Recherche…' : 'Rechercher les réseaux'}</span>
            </Button>
          </div>
        </div>

        {networks.length > 0 && (
          <div className="space-y-1.5">
            {networks.map((item) => {
              const isSelected = selectedSsid === item.ssid;
              const isSecured = Boolean(item.security && item.security !== '--');
              return (
                <div
                  key={item.ssid}
                  className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Wifi size={14} className={item.inUse ? 'text-app-primary-ink shrink-0' : 'text-app-text-muted shrink-0'} aria-hidden="true" />
                    <span className="text-sm font-semibold text-app-text">{item.ssid}</span>
                    {isSecured && <Lock size={12} className="text-app-text-muted shrink-0" aria-hidden="true" />}
                    <span className="text-xs font-mono text-app-text-muted">{item.signal}%</span>
                    {item.inUse && <Badge tone="success">Connecté</Badge>}
                  </div>
                  {!item.inUse && (
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? 'primary' : 'secondary'}
                      onClick={() => {
                        setSelectedSsid(isSelected ? null : item.ssid);
                        setWifiPassword('');
                      }}
                    >
                      <span>{isSelected ? 'Annuler' : 'Choisir'}</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {selectedSsid && (
          <form onSubmit={handleConnectWifi} className="p-3 rounded-xl bg-app-primary-soft/50 border border-app-primary-soft-border space-y-2.5">
            <label htmlFor="kiosk-wifi-password" className={fieldLabelClass}>
              Mot de passe pour « {selectedSsid} »
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="kiosk-wifi-password"
                type="password"
                value={wifiPassword}
                onChange={(e) => setWifiPassword(e.target.value)}
                placeholder="Laisser vide si réseau ouvert"
                className={`${fieldInputClass} flex-1 min-w-[200px]`}
              />
              <Button type="submit" variant="primary" size="md" disabled={connectingWifi}>
                <Check size={15} aria-hidden="true" />
                <span>{connectingWifi ? 'Connexion…' : 'Connecter'}</span>
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* 3. Double écran & HDMI */}
      <Card padding="md" className="space-y-3">
        <div className="space-y-0.5">
          <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
            <Monitor size={16} className="text-app-primary-ink" aria-hidden="true" />
            <span>Écrans & sortie HDMI</span>
          </h3>
          <p className="text-xs text-app-text-muted">
            Configurez la régie sur le portable et l'Écran Public sur la télévision HDMI.
          </p>
        </div>

        {displays.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {displays.map((d) => (
              <Badge key={d.name} tone={d.enabled ? 'success' : 'neutral'}>
                <Monitor size={13} aria-hidden="true" />
                <span>
                  {d.name}
                  {d.enabled && d.width > 0 ? ` (${d.width}×${d.height})` : ' (inactif)'}
                </span>
              </Badge>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="btn-kiosk-display-extend"
            disabled={busyDisplay}
            onClick={() => void handleDisplayMode('extend')}
          >
            <MonitorUp size={14} aria-hidden="true" />
            <span>Étendu (Régie + TV HDMI)</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busyDisplay}
            onClick={() => void handleDisplayMode('internal')}
          >
            <span>Portable seul</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busyDisplay}
            onClick={() => void handleDisplayMode('external')}
          >
            <span>TV / Projecteur seul</span>
          </Button>
          {onOpenPublicWindow && (
            <Button type="button" variant="secondary" size="sm" onClick={onOpenPublicWindow}>
              <MonitorUp size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Ouvrir l'Écran Public sur la TV</span>
            </Button>
          )}
        </div>
      </Card>

      {/* 4. Audio (sortie TV HDMI / haut-parleurs) */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
            <Volume2 size={16} className="text-app-primary-ink" aria-hidden="true" />
            <span>Audio</span>
          </h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busyAudio}
            aria-pressed={Boolean(audio?.muted)}
            onClick={() => void handleAudioPatch({ muted: !audio?.muted })}
          >
            {audio?.muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
            <span>{audio?.muted ? 'Son coupé' : 'Son activé'}</span>
          </Button>
        </div>

        {(audio?.sinks || []).length > 0 && (
          <div className="space-y-1">
            <label htmlFor="kiosk-audio-sink" className={fieldLabelClass}>
              Sortie audio
            </label>
            <select
              id="kiosk-audio-sink"
              data-testid="select-kiosk-audio-sink"
              value={audio?.defaultSink || ''}
              disabled={busyAudio}
              onChange={(e) => void handleAudioPatch({ sink: e.target.value })}
              className={fieldInputClass}
            >
              {(audio?.sinks || []).map((sink) => (
                <option key={sink.name} value={sink.name}>
                  {sink.description}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="kiosk-audio-volume" className={fieldLabelClass}>
              Volume global
            </label>
            <span className="font-mono font-bold text-app-text tabular-nums">{volumeDraft}%</span>
          </div>
          <input
            id="kiosk-audio-volume"
            data-testid="range-kiosk-audio-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumeDraft}
            disabled={busyAudio}
            onChange={(e) => setVolumeDraft(Number(e.target.value))}
            onMouseUp={() => void handleAudioPatch({ volumePct: volumeDraft })}
            onTouchEnd={() => void handleAudioPatch({ volumePct: volumeDraft })}
            onKeyUp={() => void handleAudioPatch({ volumePct: volumeDraft })}
            className="w-full accent-primary cursor-pointer"
          />
        </div>
      </Card>

      {/* 5. Mises à jour automatiques (X40 & sécurité Debian) */}
      <Card padding="md" className="space-y-3" data-testid="card-kiosk-updates">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Download size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>Mises à jour automatiques (X40 &amp; Debian)</span>
            </h3>
            <p className="text-xs text-app-text-muted">
              Téléchargement silencieux dès que le réseau Internet est disponible, installation au démarrage suivant ou hors session.
            </p>
          </div>
          {updates?.updaterInstalled && (
            <Badge tone={updateBadge.tone} data-testid="badge-kiosk-update-state">
              <span>{updateBadge.label}</span>
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {updates?.installedVersion && (
            <Badge tone="neutral">
              <span className="tabular-nums">Application v{updates.installedVersion}</span>
            </Badge>
          )}
          <Badge tone={updates?.debianSecurity?.enabled ? 'success' : 'neutral'}>
            <ShieldCheck size={13} aria-hidden="true" />
            <span>
              {updates?.debianSecurity?.enabled
                ? 'Correctifs Debian actifs'
                : 'Correctifs Debian inactifs'}
            </span>
          </Badge>
          {updates?.debianSecurity?.rebootRequired && (
            <Badge tone="warning" data-testid="badge-kiosk-reboot-required">
              <RotateCcw size={13} aria-hidden="true" />
              <span>Redémarrage recommandé</span>
            </Badge>
          )}
        </div>

        {!updates?.updaterInstalled ? (
          <p className="text-xs text-app-text-muted">
            Le service de mise à jour automatique n'est pas encore installé sur ce poste. Exécutez{' '}
            <code className="font-mono text-app-text">install-kiosk-x40.sh</code> pour l'activer.
          </p>
        ) : (
          <>
            {(updates.error || updates.message) && (
              <p
                className={
                  updates.state === 'error' || updates.state === 'rollback'
                    ? 'text-xs font-semibold text-danger'
                    : 'text-xs text-app-text-muted'
                }
              >
                {updates.error || updates.message}
              </p>
            )}

            {isUpdateBlocked && (
              <p className="text-xs font-semibold text-warning">
                Termine la session active avant de lancer une installation immédiate.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {updates.needsReload && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  data-testid="btn-kiosk-update-reload"
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Recharger l'interface</span>
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="btn-kiosk-update-check"
                disabled={busyUpdate || updates.running}
                onClick={() => void handleCheckUpdate()}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>{updates.running ? 'En cours…' : 'Vérifier maintenant'}</span>
              </Button>
              <Button
                type="button"
                variant={updates.stagedVersion && !updates.needsReload ? 'primary' : 'secondary'}
                size="sm"
                data-testid="btn-kiosk-update-apply"
                disabled={busyUpdate || updates.running || isUpdateBlocked}
                onClick={() => void handleApplyUpdate()}
              >
                <Download size={14} aria-hidden="true" />
                <span>
                  {updates.stagedVersion
                    ? `Installer v${updates.stagedVersion}`
                    : 'Installer maintenant'}
                </span>
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* 6. Alimentation du poste */}
      <Card padding="md" className="space-y-3 border-danger-border">
        <div className="space-y-0.5">
          <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
            <Power size={16} className="text-danger" aria-hidden="true" />
            <span>Alimentation</span>
          </h3>
          <p className="text-xs text-app-text-muted">
            La base SQLite est automatiquement sauvegardée avant toute extinction ou redémarrage.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="md" onClick={() => void handlePowerAction('reboot')}>
            <RotateCcw size={15} aria-hidden="true" />
            <span>Redémarrer</span>
          </Button>
          <Button type="button" variant="danger" size="md" onClick={() => void handlePowerAction('poweroff')}>
            <Power size={15} aria-hidden="true" />
            <span>Éteindre le poste</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}
