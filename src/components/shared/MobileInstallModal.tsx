import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  Download,
  QrCode,
  Share,
  PlusSquare,
  Check,
  X,
  Tablet,
  Wifi,
  Globe,
  FileUp,
  Copy,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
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
import ScrollZone from './ScrollZone';

interface MobileInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: any;
  onInstallPwa: () => void;
  isStandalone: boolean;
}

type QrDistributionMode = 'lan' | 'github';

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} Mo`;
}

export default function MobileInstallModal({
  isOpen,
  onClose,
  deferredPrompt,
  onInstallPwa,
  isStandalone
}: MobileInstallModalProps) {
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

  useEffect(() => {
    if (!isOpen) {
      if (hasPcCompanion) void stopLanApkServer();
      return;
    }
    if (qrMode === 'lan' && hasPcCompanion) {
      void refreshAndStartLanIfReady();
    } else if (qrMode === 'github' && hasPcCompanion) {
      void stopLanApkServer();
    }
  }, [isOpen, qrMode, hasPcCompanion, refreshAndStartLanIfReady]);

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
    if (!isOpen || !activeQrTarget) {
      setQrCodeDataUrl('');
      return;
    }
    QRCode.toDataURL(activeQrTarget, {
      width: 280,
      margin: 2,
      color: {
        dark: '#180A2b',
        light: '#ffffff'
      }
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch(() => setQrCodeDataUrl(''));
  }, [isOpen, activeQrTarget]);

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

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-install-title"
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-app-card border-2 border-primary/40 rounded-3xl max-w-lg w-full shadow-2xl relative overflow-hidden max-h-[90dvh] flex flex-col text-app-text"
        >
          <ScrollZone kind="page" className="p-5 sm:p-6 space-y-4">
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              title="Fermer"
              className="absolute top-4 right-4 p-2 rounded-xl bg-app-input border border-app-card-border hover:border-primary/50 text-app-text-muted hover:text-app-text transition cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="w-11 h-11 rounded-2xl bg-primary/20 border border-primary/40 text-app-primary-ink flex items-center justify-center shrink-0 shadow-md shadow-primary/20">
                <QrCode size={22} aria-hidden="true" />
              </div>
              <div>
                <span className="text-micro font-black uppercase tracking-wider text-app-primary-ink font-display block">
                  Nouvelles tablettes & téléphones
                </span>
                <h3 id="mobile-install-title" className="text-lg sm:text-xl font-bold font-display uppercase tracking-tight text-app-text">
                  Installer l'application (QR)
                </h3>
              </div>
            </div>

            {isStandalone && (
              <div className="p-3 rounded-2xl bg-app-primary-soft border border-primary/40 text-xs text-app-primary-ink flex items-center gap-2">
                <Check size={16} className="shrink-0" aria-hidden="true" />
                <span>Cette application est déjà installée sur cet appareil.</span>
              </div>
            )}

            {/* Onglets Android APK vs iOS PWA */}
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-app-input border border-app-card-border text-xs font-bold font-display uppercase">
              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`flex-1 py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'android'
                    ? 'bg-primary text-secondary font-black shadow-sm'
                    : 'text-app-text-muted hover:text-app-text'
                }`}
              >
                <Smartphone size={14} aria-hidden="true" />
                <span>Android (APK QR)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className={`flex-1 py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'ios'
                    ? 'bg-primary text-secondary font-black shadow-sm'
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
                  <button
                    type="button"
                    onClick={onInstallPwa}
                    className="w-full py-3 px-4 rounded-2xl bg-primary text-secondary hover:brightness-110 font-bold font-display text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-primary/25 cursor-pointer transition"
                  >
                    <Download size={18} aria-hidden="true" />
                    <span>Installer maintenant sur cet Android</span>
                  </button>
                )}

                {/* Bascule Serveur local PC (hors-ligne) vs Lien direct GitHub */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-app-input border border-app-card-border">
                  <button
                    type="button"
                    onClick={() => setQrMode('lan')}
                    className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-display font-bold uppercase cursor-pointer flex items-center justify-center gap-1.5 transition ${
                      qrMode === 'lan'
                        ? 'bg-primary text-secondary font-black'
                        : 'text-app-text-muted hover:text-app-text'
                    }`}
                  >
                    <Wifi size={14} aria-hidden="true" />
                    <span>Wi-Fi local (hors-ligne)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('github')}
                    className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-display font-bold uppercase cursor-pointer flex items-center justify-center gap-1.5 transition ${
                      qrMode === 'github'
                        ? 'bg-primary text-secondary font-black'
                        : 'text-app-text-muted hover:text-app-text'
                    }`}
                  >
                    <Globe size={14} aria-hidden="true" />
                    <span>GitHub direct (Internet)</span>
                  </button>
                </div>

                {qrMode === 'lan' && (
                  <div className="space-y-3">
                    {!hasPcCompanion ? (
                      <div className="p-3.5 rounded-2xl bg-warning/15 border border-warning/40 text-xs text-app-text space-y-2">
                        <p className="font-bold">
                          Le serveur local hors-ligne est disponible depuis l'application PC (Windows / Linux).
                        </p>
                        <button
                          type="button"
                          onClick={() => setQrMode('github')}
                          className="min-h-9 px-3 py-1.5 rounded-xl bg-primary text-secondary font-display font-bold uppercase text-xs cursor-pointer"
                        >
                          Utiliser le QR GitHub direct
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="p-3 rounded-2xl bg-app-input border border-app-card-border space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-app-text">
                              {pcStatus?.cached
                                ? `APK en cache : v${pcStatus.cached.version} (${formatMb(pcStatus.cached.size)})`
                                : 'Aucun APK encore en cache sur ce PC'}
                            </span>
                            {pcStatus?.lan.running && (
                              <span className="px-2 py-0.5 rounded-full bg-success/15 border border-success/40 text-success text-micro font-bold uppercase">
                                Serveur actif
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleSyncGithubCache}
                              disabled={busy}
                              className="min-h-9 px-3 py-1.5 rounded-xl bg-primary text-secondary font-display font-black uppercase text-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              <RefreshCw size={13} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
                              <span>{pcStatus?.cached ? 'Actualiser depuis GitHub' : 'Télécharger depuis GitHub'}</span>
                            </button>
                            <label className="min-h-9 px-3 py-1.5 rounded-xl bg-app-card border border-app-card-border hover:border-primary/60 text-app-text font-display font-bold uppercase text-xs cursor-pointer inline-flex items-center gap-1.5">
                              <FileUp size={13} aria-hidden="true" />
                              <span>Choisir un .apk</span>
                              <input
                                type="file"
                                accept=".apk,application/vnd.android.package-archive"
                                className="sr-only"
                                onChange={handlePickLocalApk}
                                disabled={busy}
                              />
                            </label>
                          </div>
                        </div>

                        {pcStatus?.lan.urls && pcStatus.lan.urls.length > 1 && (
                          <div className="space-y-1">
                            <label htmlFor="apk-lan-select" className="text-micro font-bold uppercase text-app-text-muted block">
                              Réseau Wi-Fi utilisé par les tablettes
                            </label>
                            <select
                              id="apk-lan-select"
                              value={selectedLanUrl}
                              onChange={(e) => setSelectedLanUrl(e.target.value)}
                              className="w-full min-h-10 px-3 py-1.5 rounded-xl bg-app-input border border-app-card-border text-xs font-mono text-app-text"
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
                  <div className="flex flex-col items-center text-center space-y-2.5 p-4 rounded-2xl bg-app-input border border-app-card-border">
                    <div className="p-3 bg-white rounded-2xl border-2 border-primary/50 shadow-md">
                      {qrCodeDataUrl ? (
                        <img
                          src={qrCodeDataUrl}
                          alt="Code QR pour télécharger l'application Android"
                          className="w-52 h-52 object-contain"
                        />
                      ) : (
                        <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-600">
                          Génération du QR…
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-app-text font-semibold max-w-sm">
                      {qrMode === 'lan'
                        ? 'Ouvrez la caméra de la tablette (sur le même Wi-Fi) et scannez ce QR pour installer sans taper d’adresse.'
                        : 'Ouvrez la caméra de la tablette (connectée à Internet) pour télécharger directement le dernier APK depuis GitHub.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                      <code
                        data-testid="apk-qr-url"
                        className="px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border text-micro font-mono text-app-text-muted break-all"
                      >
                        {activeQrTarget}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyUrl}
                        aria-label="Copier l'adresse de téléchargement"
                        className="min-h-8 px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border text-micro font-bold text-app-text hover:border-primary/60 cursor-pointer inline-flex items-center gap-1"
                      >
                        {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                        <span>{copied ? 'Copié' : 'Copier'}</span>
                      </button>
                      {qrMode === 'github' && (
                        <a
                          href={GITHUB_DIRECT_APK_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border text-micro font-bold text-app-primary-ink hover:border-primary/60 inline-flex items-center gap-1"
                        >
                          <ExternalLink size={12} />
                          <span>Ouvrir</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'ios' && (
              <div className="space-y-3.5">
                <div className="p-4 rounded-2xl bg-app-input border border-app-card-border space-y-2.5 text-xs">
                  <div className="font-bold text-app-text flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-primary/20 text-app-primary-ink flex items-center justify-center text-micro font-black">
                      1
                    </span>
                    <span>Ouvrez la version Web dans <strong>Safari</strong> sur votre iPhone/iPad</span>
                  </div>
                  <div className="font-bold text-app-text flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-primary/20 text-app-primary-ink flex items-center justify-center text-micro font-black">
                      2
                    </span>
                    <span className="flex items-center gap-1.5">
                      Appuyez sur <strong>Partager</strong> <Share size={14} className="text-app-primary-ink inline" /> en bas
                    </span>
                  </div>
                  <div className="font-bold text-app-text flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-primary/20 text-app-primary-ink flex items-center justify-center text-micro font-black">
                      3
                    </span>
                    <span className="flex items-center gap-1.5">
                      Choisissez <strong>« Sur l'écran d'accueil »</strong> <PlusSquare size={14} className="text-app-primary-ink inline" />
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-app-card-border flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleDownloadStandaloneMobile}
                title="Télécharger l'application complète sous forme de fichier autonome"
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-app-input border border-app-card-border hover:border-primary/50 text-xs font-bold text-app-text transition cursor-pointer"
              >
                {downloadSuccess ? (
                  <>
                    <Check size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span className="text-app-primary-ink">Fichier téléchargé !</span>
                  </>
                ) : (
                  <>
                    <Download size={14} aria-hidden="true" />
                    <span>Package Mobile (.html)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-app-card border border-app-card-border text-xs font-bold text-app-text-muted hover:text-app-text transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </ScrollZone>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
