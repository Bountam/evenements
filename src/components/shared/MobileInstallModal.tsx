import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  Download,
  QrCode,
  Share,
  PlusSquare,
  Check,
  Tablet,
  Wifi,
  Globe,
  FileUp,
  Copy,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { saveFile } from '../../utils/saveFile';
import { versionDepuisNomFichier } from '../../net/miseAJour';
import {
  GITHUB_DIRECT_APK_URL,
  getCachedApkStatus,
  isPcApkCompanionAvailable,
  startLanApkServer,
  stopLanApkServer,
  syncGithubApkOnPc,
  uploadLocalApkToPc,
  type PcApkStatus
} from '../../utils/apkCache';
import Modal from './Modal';
import Button from './Button';
import Card from './Card';
import Badge from './Badge';

export interface MobileInstallPanelProps {
  deferredPrompt: any;
  onInstallPwa: () => void;
  isStandalone: boolean;
}

interface MobileInstallModalProps extends MobileInstallPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

type QrDistributionMode = 'lan' | 'github';

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} Mo`;
}

/** Panneau inline d'installation mobile (QR APK LAN / GitHub, PWA iOS/Android, package autonome .html). */
export function MobileInstallPanel({
  deferredPrompt,
  onInstallPwa,
  isStandalone
}: MobileInstallPanelProps) {
  const hasPcCompanion = isPcApkCompanionAvailable();
  const [activeTab, setActiveTab] = useState<'android' | 'ios'>('android');
  const [qrMode, setQrMode] = useState<QrDistributionMode>(() => (hasPcCompanion ? 'lan' : 'github'));
  const [pcStatus, setPcStatus] = useState<PcApkStatus | null>(null);
  const [selectedLanUrl, setSelectedLanUrl] = useState<string>('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && navigator.userAgent) {
      const ua = navigator.userAgent.toLowerCase();
      if (/iphone|ipad|ipod/.test(ua)) setActiveTab('ios');
      else setActiveTab('android');
    }
  }, []);

  const refreshAndStartLanIfReady = useCallback(async () => {
    if (!hasPcCompanion) return;
    setErrorMsg('');
    const current = await getCachedApkStatus();
    if (current) setPcStatus(current);
    if (current?.cached && !current.lan.running) {
      const started = await startLanApkServer();
      if (started) {
        setPcStatus(started);
        if (started.lan.urls.length > 0) setSelectedLanUrl(started.lan.urls[0].url);
      }
    } else if (current?.lan.urls.length) {
      setSelectedLanUrl((prev) =>
        current.lan.urls.some((u) => u.url === prev) ? prev : current.lan.urls[0].url
      );
    }
  }, [hasPcCompanion]);

  // Cycle de vie strict du serveur APK LAN : démarrage au montage en mode LAN, arrêt au passage GitHub ou démontage
  useEffect(() => {
    if (!hasPcCompanion) return;
    if (qrMode === 'lan') {
      void refreshAndStartLanIfReady();
    } else {
      void stopLanApkServer();
    }
  }, [qrMode, hasPcCompanion, refreshAndStartLanIfReady]);

  useEffect(() => {
    return () => {
      if (hasPcCompanion) void stopLanApkServer();
    };
  }, [hasPcCompanion]);

  const activeQrTarget =
    qrMode === 'github'
      ? GITHUB_DIRECT_APK_URL
      : selectedLanUrl || pcStatus?.lan.urls[0]?.url || '';

  useEffect(() => {
    if (!activeQrTarget) {
      setQrCodeDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeQrTarget, {
      width: 280,
      margin: 2,
      color: {
        dark: '#180A2b',
        light: '#ffffff'
      }
    })
      .then((url) => {
        if (!cancelled) setQrCodeDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrCodeDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeQrTarget]);

  const handleSyncGithubCache = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await syncGithubApkOnPc();
      if (!res?.ok) {
        setErrorMsg(res?.error || 'Téléchargement impossible depuis GitHub.');
        return;
      }
      const started = await startLanApkServer();
      const next = started || res;
      setPcStatus(next);
      if (next.lan.urls.length > 0) setSelectedLanUrl(next.lan.urls[0].url);
    } finally {
      setBusy(false);
    }
  };

  const handlePickLocalApk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const version = versionDepuisNomFichier(file.name) || __APP_VERSION__;
    setBusy(true);
    setErrorMsg('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = await uploadLocalApkToPc(bytes, version);
      if (!res?.ok) {
        setErrorMsg(res?.error || "Impossible d'enregistrer cet APK.");
        return;
      }
      const started = await startLanApkServer();
      const next = started || res;
      setPcStatus(next);
      if (next.lan.urls.length > 0) setSelectedLanUrl(next.lan.urls[0].url);
    } catch {
      setErrorMsg('Lecture du fichier APK impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!activeQrTarget) return;
    try {
      await navigator.clipboard.writeText(activeQrTarget);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers bloqué
    }
  };

  const handleDownloadStandaloneMobile = async () => {
    try {
      const htmlContent = document.documentElement.outerHTML;
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const saved = await saveFile('InsertechEvenements-Mobile.html', blob);
      if (saved !== 'enregistre') return;
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 4000);
    } catch (err) {
      console.error('Erreur téléchargement autonome:', err);
    }
  };

  return (
    <div className="space-y-4 text-app-text">
      {isStandalone && (
        <div className="p-3 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-xs text-app-primary-ink flex items-center gap-2 font-semibold">
          <Check size={15} className="shrink-0" aria-hidden="true" />
          <span>Application déjà installée sur cet appareil.</span>
        </div>
      )}

      {/* Sélecteur plateforme Android APK vs iPhone / iPad PWA */}
      <div
        role="tablist"
        aria-label="Plateforme mobile"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'android'}
          onClick={() => setActiveTab('android')}
          className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-semibold text-balance transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'android'
              ? 'bg-primary text-secondary font-bold shadow-xs'
              : 'text-app-text-muted hover:text-app-text'
          }`}
        >
          <Smartphone size={14} aria-hidden="true" />
          <span>Android (APK)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ios'}
          onClick={() => setActiveTab('ios')}
          className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-semibold text-balance transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'ios'
              ? 'bg-primary text-secondary font-bold shadow-xs'
              : 'text-app-text-muted hover:text-app-text'
          }`}
        >
          <Tablet size={14} aria-hidden="true" />
          <span>iPhone / iPad (PWA)</span>
        </button>
      </div>

      {activeTab === 'android' && (
        <div className="space-y-3.5">
          {deferredPrompt && (
            <Button
              variant="primary"
              size="md"
              onClick={onInstallPwa}
              className="w-full"
            >
              <Download size={16} aria-hidden="true" />
              <span>Installer maintenant sur cet Android</span>
            </Button>
          )}

          {/* Source du QR : Wi-Fi local (hors-ligne) vs GitHub direct */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border">
            <button
              type="button"
              onClick={() => setQrMode('lan')}
              title="Diffuse l'APK directement depuis le cache du PC sur le Wi-Fi local, sans internet sur la tablette."
              aria-pressed={qrMode === 'lan'}
              className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-semibold text-balance cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                qrMode === 'lan'
                  ? 'bg-primary text-secondary font-bold shadow-xs'
                  : 'text-app-text-muted hover:text-app-text'
              }`}
            >
              <Wifi size={14} aria-hidden="true" />
              <span>Wi-Fi local</span>
            </button>
            <button
              type="button"
              onClick={() => setQrMode('github')}
              title="Lien direct vers la dernière version publiée sur GitHub Releases (requiert internet sur la tablette)."
              aria-pressed={qrMode === 'github'}
              className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-semibold text-balance cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                qrMode === 'github'
                  ? 'bg-primary text-secondary font-bold shadow-xs'
                  : 'text-app-text-muted hover:text-app-text'
              }`}
            >
              <Globe size={14} aria-hidden="true" />
              <span>GitHub direct</span>
            </button>
          </div>

          {qrMode === 'lan' && (
            <div className="space-y-3">
              {!hasPcCompanion ? (
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-warning-soft border border-warning-border text-xs text-app-text space-y-2.5"
                >
                  <p className="font-semibold">
                    Le serveur local hors-ligne nécessite l'application PC (Windows / Linux).
                  </p>
                  <Button variant="primary" size="sm" className="rounded-lg" onClick={() => setQrMode('github')}>
                    Utiliser le QR GitHub direct
                  </Button>
                </div>
              ) : (
                <>
                  <Card variant="subtle" padding="sm" className="rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-app-text">
                        {pcStatus?.cached
                          ? `APK en cache : v${pcStatus.cached.version} (${formatMb(pcStatus.cached.size)})`
                          : 'Aucun APK en cache sur ce PC'}
                      </span>
                      {pcStatus?.lan.running && <Badge tone="success">Serveur actif</Badge>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="rounded-lg"
                        onClick={handleSyncGithubCache}
                        disabled={busy}
                        title="Télécharge la dernière release Android sur ce PC pour la diffuser hors-ligne."
                      >
                        <RefreshCw size={13} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
                        <span>{pcStatus?.cached ? 'Actualiser depuis GitHub' : 'Télécharger depuis GitHub'}</span>
                      </Button>
                      <label
                        title="Charger un fichier .apk déjà présent sur ce poste dans le serveur local."
                        className="min-h-9 px-3 py-1.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-app-text font-semibold text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FileUp size={13} aria-hidden="true" />
                        <span>Choisir un .apk</span>
                        <input
                          type="file"
                          accept=".apk,application/vnd.android.package-archive"
                          className="hidden"
                          onChange={handlePickLocalApk}
                          disabled={busy}
                        />
                      </label>
                    </div>
                  </Card>

                  {pcStatus?.lan.urls && pcStatus.lan.urls.length > 1 && (
                    <div className="space-y-1">
                      <label htmlFor="apk-lan-select" className="text-xs font-semibold text-app-text-muted block">
                        Interface réseau des tablettes
                      </label>
                      <select
                        id="apk-lan-select"
                        value={selectedLanUrl}
                        onChange={(e) => setSelectedLanUrl(e.target.value)}
                        className="w-full min-h-10 px-3 py-1.5 rounded-xl bg-app-input border border-app-input-border text-xs font-mono text-app-text"
                      >
                        {pcStatus.lan.urls.map((u) => (
                          <option key={u.url} value={u.url}>
                            {u.nom} — {u.url}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-bold text-danger">
              {errorMsg}
            </p>
          )}

          {activeQrTarget && (
            <Card
              variant="subtle"
              padding="md"
              className="flex flex-col items-center text-center space-y-3"
              title={
                qrMode === 'lan'
                  ? 'Scannez ce QR depuis la caméra de la tablette sur le même Wi-Fi pour télécharger l’APK hors-ligne.'
                  : 'Scannez ce QR depuis une tablette reliée à internet pour télécharger le dernier APK GitHub.'
              }
            >
              <div className="p-3 bg-white rounded-xl border border-app-card-border shadow-xs">
                {qrCodeDataUrl ? (
                  <img
                    src={qrCodeDataUrl}
                    alt="Code QR pour télécharger l'application Android"
                    className="w-48 h-48 object-contain"
                  />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-xs text-app-text-muted">
                    Génération du QR…
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <code
                  data-testid="apk-qr-url"
                  className="px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border text-micro font-mono text-app-text-muted break-all"
                >
                  {activeQrTarget}
                </code>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-lg"
                  onClick={handleCopyUrl}
                  aria-label="Copier l'adresse de téléchargement"
                >
                  {copied ? <Check size={13} className="text-success" aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  <span>{copied ? 'Copié' : 'Copier'}</span>
                </Button>
                {qrMode === 'github' && (
                  <a
                    href={GITHUB_DIRECT_APK_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-9 px-3 py-1.5 rounded-lg bg-app-card border border-app-card-border text-xs font-semibold text-app-primary-ink hover:border-app-primary-soft-border inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                    <span>Ouvrir</span>
                  </a>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'ios' && (
        <Card
          variant="subtle"
          padding="md"
          className="space-y-2.5 text-xs"
          title="Installation en application web autonome via Safari sur iPhone ou iPad."
        >
          <div className="font-semibold text-app-text flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center text-micro font-bold shrink-0">
              1
            </span>
            <span>Ouvrir dans <strong>Safari</strong></span>
          </div>
          <div className="font-semibold text-app-text flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center text-micro font-bold shrink-0">
              2
            </span>
            <span className="inline-flex items-center gap-1.5 flex-wrap">
              Toucher <strong>Partager</strong> <Share size={14} className="text-app-primary-ink" aria-hidden="true" />
            </span>
          </div>
          <div className="font-semibold text-app-text flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center text-micro font-bold shrink-0">
              3
            </span>
            <span className="inline-flex items-center gap-1.5 flex-wrap">
              Choisir <strong>« Sur l'écran d'accueil »</strong> <PlusSquare size={14} className="text-app-primary-ink" aria-hidden="true" />
            </span>
          </div>
        </Card>
      )}

      <div className="pt-2 border-t border-app-card-border flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="subtle"
          size="sm"
          onClick={handleDownloadStandaloneMobile}
          title="Exporter l'application complète sous forme d'un seul fichier HTML autonome."
        >
          {downloadSuccess ? (
            <>
              <Check size={14} className="text-success" aria-hidden="true" />
              <span>Fichier enregistré</span>
            </>
          ) : (
            <>
              <Download size={14} aria-hidden="true" />
              <span>Package Mobile (.html)</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

/** Mince wrapper modal conservé le temps de la migration vers NetworkDevicesPanel. */
export default function MobileInstallModal({
  isOpen,
  onClose,
  deferredPrompt,
  onInstallPwa,
  isStandalone
}: MobileInstallModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Installer l'application (QR)"
      icon={QrCode}
      maxWidth="max-w-lg"
      id="mobile-install-title"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Fermer
        </Button>
      }
    >
      {isOpen && (
        <MobileInstallPanel
          deferredPrompt={deferredPrompt}
          onInstallPwa={onInstallPwa}
          isStandalone={isStandalone}
        />
      )}
    </Modal>
  );
}
