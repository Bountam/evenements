import React, { useState, useEffect, useRef } from 'react';
import { EventSettings, EventStatus, WorkRole } from './types';
import { db, notifySync, registerSyncListener, saveAutoSnapshot } from './db';
import {
  SqliteBackupStatus,
  getCompanionEndpoint,
  getSqliteBackupStatus,
  onSqliteBackupStatus,
  restoreFromSqliteIfEmpty,
  sauvegarderMaintenant,
  startSqliteBackup
} from './utils/sqliteBackup';
import { fetchKioskSystemStatus, reportKioskSessionActivity, triggerKioskUpdate } from './services/kioskSystemService';
import {
  FileBackupState,
  enableFileBackup,
  getFileBackupName,
  getFileBackupState,
  requestPersistentStorage,
  writeFileBackup
} from './utils/backupFile';
import {
  ReleaseUpdateInfo,
  checkForUpdates,
  clearReleaseDismissal,
  getAppVersion,
  ignoreRelease,
  postponeRelease
} from './utils/updateCheck';
import { networkManager, type SyncIndicatorColor } from './network';
import { startScreenWakeLock } from './utils/wakeLock';
import { initVirtualKeyboardObserver } from './utils/virtualKeyboard';
import DashboardShell from './components/DashboardShell';
import ReparothonMatrix from './components/matrices/ReparothonMatrix';
import TeardownMatrix from './components/matrices/TeardownMatrix';
import type { TabBadge } from './components/shared/TabSwitcher';
import GenericMatrix from './components/matrices/GenericMatrix';
import InstallFestMatrix from './components/matrices/InstallFestMatrix';
import { showToast } from './components/shared/Toast';
import { parseImportFile, type ImportCommitResult, type ImportPreviewBundle } from './utils/universalImport';
import ScrollZone from './components/shared/ScrollZone';
import Modal from './components/shared/Modal';
import { readJoinCodeFromUrl, clearJoinCodeFromUrl, parseJoinLink } from './utils/joinLink';
import ThemeToggle from './components/shared/ThemeToggle';
import VolunteerSurveyButton from './components/shared/VolunteerSurveyButton';
import Button from './components/shared/Button';
import Card from './components/shared/Card';
import BrandLogo from './components/shared/BrandLogo';
import { resolveEventStatus } from './utils/eventStatus';
import { HolidayGarlandBar, HolidaySnowLayer } from './components/shared/HolidayDecorations';
import { useHolidayMode } from './utils/holidayTheme';
import {
  bloquerPaysage,
  desepingler,
  epingler,
  fileAccept,
  garderEcranAllume,
  onBoutonRetour,
  onLienOuvert,
  pleinEcran,
  quitterApplication
} from './native/android';
import { confirmDialog } from './components/shared/ConfirmDialog';
import {
  WORK_ROLE_LABELS,
  buildMobileSessionToken,
  canLockWorkRole,
  createDefaultPinLock,
  getDeviceRole,
  getEffectivePinLock,
  getOrCreateJudgeDeviceId,
  readEventPinLock,
  readInitialAdminUnlocked,
  readInitialMobileOnboarded,
  readLandscapeLock,
  readLocked,
  readMobileTechId,
  readMobileVolunteerName,
  readSavedMode,
  readSavedWorkRole,
  resetMobileSessionStorage,
  saveAdminUnlocked,
  saveLocked,
  saveMobileOnboarded,
  saveMobileOnboardedSession,
  saveMode,
  saveWorkRole,
  storePinCopy,
  tabForMode,
  type ModeUsage
} from './utils/modeLock';
import { otherActiveAlertsCount, useAllEventsLiveSummaries } from './utils/adminMetrics';
import AdminControlTower, { type TowerHubId } from './components/admin/AdminControlTower';
import AdminDirectView from './components/admin/AdminDirectView';
import AdminRoleSwitcherView from './components/admin/AdminRoleSwitcherView';
import AdminSettingsHub, { type SettingsRouteRequest } from './components/admin/AdminSettingsHub';
import AdminPublicControlView from './components/admin/AdminPublicControlView';
import type { DataHubSubTab } from './components/admin/DataExchangeHub';
import type { NetworkSubTab } from './components/admin/NetworkDevicesPanel';
import MobileOnboardingWizard from './components/tablette/MobileOnboardingWizard';
import TabletUpdateOverlay from './components/tablette/TabletUpdateOverlay';
import ModeControls from './components/tablette/ModeControls';
import PinDialog from './components/tablette/PinDialog';
import PanneauTablette, { TEXTE_NAVIGATEUR } from './components/reseau/PanneauTablette';
import RejoindreEvenement, { rejoindreAvecLien, TEXTE_QR_INCONNU } from './components/tablette/RejoindreEvenement';
import { AlertTriangle, ArrowRight, ShieldCheck, Wifi } from 'lucide-react';

// Fenêtre dédiée à l'écran public (ouverte avec ?vue=public) : toujours verrouillée sur l'onglet public
const IS_PUBLIC_WINDOW =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('vue') === 'public';

// Tablette (application Android) : elle rejoint l'activité du PC hôte et n'en crée jamais
const IS_TABLET = getDeviceRole() === 'tablette';
// Texte de 16 px minimum et cibles tactiles sur tablette (voir index.css, html.appareil-tactile)
if (IS_TABLET && typeof document !== 'undefined') document.documentElement.classList.add('appareil-tactile');

// Onglet courant mémorisé par fenêtre, pour survivre à un rechargement
const TAB_STORAGE_KEY = 'insertech_current_tab';

function readSavedTab(): string {
  if (IS_PUBLIC_WINDOW) return 'public';
  const modeTab = IS_TABLET ? readSavedMode() : null;
  if (modeTab && tabForMode(modeTab)) return tabForMode(modeTab) as string;
  try {
    return sessionStorage.getItem(TAB_STORAGE_KEY) || 'accueil';
  } catch {
    return 'accueil';
  }
}

export default function App() {
  const [activeEvent, setActiveEvent] = useState<EventSettings | null>(null);
  const [pastEvents, setPastEvents] = useState<EventSettings[]>([]);
  const [currentTab, setCurrentTab] = useState<string>(readSavedTab);
  const [tabBadges, setTabBadges] = useState<Record<string, TabBadge>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<any>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(false);
  const holidayHomeEnabled = useHolidayMode(activeEvent);
  const jsonImportRef = useRef<HTMLInputElement>(null);

  // Tablette / Mobile : onboarding 4 étapes, rôle actif et session Admin PIN
  const [tabletMode, setTabletMode] = useState<ModeUsage | null>(() => (IS_TABLET ? readSavedMode() : null));
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() => !IS_TABLET || readInitialAdminUnlocked());
  const [showMobileAdminPin, setShowMobileAdminPin] = useState(false);
  const [workRole, setWorkRole] = useState<WorkRole>(() => (IS_TABLET ? readSavedWorkRole('accueil') : 'admin'));
  const [mobileOnboarded, setMobileOnboarded] = useState<boolean>(() => !IS_TABLET || readInitialMobileOnboarded());
  const [showRoleWizardStep, setShowRoleWizardStep] = useState<'event' | 'role' | null>(null);
  const [mobileVolunteerName, setMobileVolunteerName] = useState<string>(() => readMobileVolunteerName());
  const [mobileTechId, setMobileTechId] = useState<string>(() => readMobileTechId());
  const [hostActiveEvents, setHostActiveEvents] = useState<EventSettings[]>(() => networkManager.getAvailableHostEvents());
  const [isModeLocked, setIsModeLocked] = useState<boolean>(() => IS_TABLET && readLocked());
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [isLaptopLocked, setIsLaptopLocked] = useState(false);
  const [isLandscapeLocked] = useState<boolean>(() => IS_TABLET && readLandscapeLock());
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px), (max-height: 480px)').matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px), (max-height: 480px)');
    const sync = () => setIsNarrowViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Navigation inline persistante Admin (zéro modale)
  const [towerHub, setTowerHub] = useState<TowerHubId>('evenements');
  const [towerCreateMode, setTowerCreateMode] = useState<boolean>(false);
  const [towerDataSubTab, setTowerDataSubTab] = useState<DataHubSubTab>('import_export');
  const [towerDataScopeId, setTowerDataScopeId] = useState<string | undefined>(undefined);
  const [towerNetworkSubTab, setTowerNetworkSubTab] = useState<NetworkSubTab>('lan');
  const [settingsRoute, setSettingsRoute] = useState<SettingsRouteRequest | null>(null);
  const [requestedDirectSection, setRequestedDirectSection] = useState<string | null>(null);
  const [isPublicFullscreenMode, setIsPublicFullscreenMode] = useState(false);

  useEffect(() => {
    if (currentTab !== 'public') {
      setIsPublicFullscreenMode(false);
    }
  }, [currentTab, activeEvent?.id]);

  const isAdminSession = !IS_TABLET || adminUnlocked;
  const effectiveWorkRole: WorkRole = workRole;
  const estSurEcranArrivee = IS_TABLET && !adminUnlocked && (!activeEvent || !mobileOnboarded || showRoleWizardStep !== null);
  useEffect(() => {
    if (!IS_TABLET) return;
    networkManager.setSurEcranArrivee(estSurEcranArrivee);
  }, [estSurEcranArrivee]);
  useEffect(() => {
    if (IS_TABLET || IS_PUBLIC_WINDOW) return;
    return startScreenWakeLock();
  }, []);

  useEffect(() => initVirtualKeyboardObserver(), []);

  // Gestion de l'installation PWA Android / Tablette
  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true ||
      window.location.protocol === 'file:';
    setIsStandalonePwa(isStandalone);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e);
    };

    const handleAppInstalled = () => {
      setDeferredPwaPrompt(null);
      setIsStandalonePwa(true);
      showToast('Application installée avec succès sur votre appareil !', 'success');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (deferredPwaPrompt) {
      deferredPwaPrompt.prompt();
      const { outcome } = await deferredPwaPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPwaPrompt(null);
      }
    } else if (isAdminSession) {
      if (activeEvent) {
        if (effectiveWorkRole !== 'admin') {
          setWorkRole('admin');
          if (IS_TABLET) saveWorkRole('admin');
        }
        setCurrentTab('reglages');
        setSettingsRoute({ section: 'reseau', networkSubTab: 'apk', nonce: Date.now() });
      } else {
        setTowerCreateMode(false);
        setTowerNetworkSubTab('apk');
        setTowerHub('reseau');
      }
    }
  };

  // Thème clair/foncé d'Insertech (« Atelier lumineux » clair par défaut)
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() => {
    return localStorage.getItem('insertech_theme_light') !== 'false';
  });

  useEffect(() => {
    if (isLightTheme) {
      document.documentElement.classList.add('light');
      document.body.classList.add('light');
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark');
      localStorage.setItem('insertech_theme_light', 'true');
    } else {
      document.documentElement.classList.remove('light');
      document.body.classList.remove('light');
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
      localStorage.setItem('insertech_theme_light', 'false');
    }
  }, [isLightTheme]);

  // Le navigateur garde la base locale même quand l'espace disque manque
  useEffect(() => {
    if (!IS_PUBLIC_WINDOW) requestPersistentStorage();
  }, []);

  // Sauvegarde SQLite (exe PC, APK) : état affiché dans l'en-tête
  const [sqliteStatus, setSqliteStatus] = useState<{ status: SqliteBackupStatus; at: number | null }>(() => {
    const s = getSqliteBackupStatus();
    return { status: s.status, at: s.lastSavedAt };
  });
  useEffect(() => onSqliteBackupStatus((status, at) => setSqliteStatus({ status, at })), []);

  // Fichier de secours sur le disque : réécrit chaque minute quand les données ont changé
  const [fileBackupState, setFileBackupState] = useState<FileBackupState>('unsupported');
  const [fileBackupName, setFileBackupName] = useState<string | null>(null);
  useEffect(() => {
    if (!activeEvent || IS_PUBLIC_WINDOW) return;
    const eventId = activeEvent.id;
    let cancelled = false;
    let dirty = true;
    getFileBackupState(eventId).then((state) => {
      if (!cancelled) setFileBackupState(state);
    });
    getFileBackupName(eventId).then((name) => {
      if (!cancelled) setFileBackupName(name);
    });
    const unsubscribe = registerSyncListener(() => {
      dirty = true;
    });
    const timer = setInterval(async () => {
      if (!dirty) return;
      try {
        if (await writeFileBackup(eventId)) {
          dirty = false;
        } else if ((await getFileBackupState(eventId)) === 'needs-permission' && !cancelled) {
          setFileBackupState('needs-permission');
        }
      } catch (e) {
        console.warn('Échec du fichier de secours :', e);
      }
    }, 60000);
    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(timer);
    };
  }, [activeEvent?.id]);

  const handleFileBackupClick = async () => {
    if (!activeEvent) return;
    try {
      const state = await enableFileBackup(
        activeEvent.id,
        `insertech_secours_${activeEvent.name}_${activeEvent.date}.json`.replace(/[\\/:*?"<>|]+/g, '-')
      );
      setFileBackupState(state);
      setFileBackupName(await getFileBackupName(activeEvent.id));
      if (state === 'on' && (await writeFileBackup(activeEvent.id))) {
        showToast('Fichier de secours enregistré. Il sera mis à jour chaque minute.', 'success');
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        console.error(e);
        showToast("Impossible d'écrire le fichier de secours.", 'error');
      }
    }
  };

  // Sauvegarde automatique locale toutes les 5 minutes (300 000 ms)
  useEffect(() => {
    if (!activeEvent) return;

    const initialTimer = setTimeout(() => {
      saveAutoSnapshot(activeEvent.id);
    }, 20000);

    const intervalTimer = setInterval(() => {
      saveAutoSnapshot(activeEvent.id).then((snap) => {
        if (snap) {
          showToast('Sauvegarde automatique locale effectuée', 'info');
        }
      });
    }, 300000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
    };
  }, [activeEvent?.id]);

  // Mémoriser l'onglet courant de cette fenêtre
  useEffect(() => {
    try {
      sessionStorage.setItem(TAB_STORAGE_KEY, currentTab);
    } catch {
      // Ignorer si sessionStorage indisponible
    }
  }, [currentTab]);

  const publicWindowRef = useRef<Window | null>(null);

  // Ouvrir l'écran public dans une fenêtre séparée (une seule instance réutilisée si déjà ouverte)
  const handleOpenPublicWindow = () => {
    if (publicWindowRef.current && !publicWindowRef.current.closed) {
      publicWindowRef.current.focus();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('vue', 'public');
    const companion = getCompanionEndpoint();
    if (companion) {
      try {
        const port = new URL(companion.base).port;
        if (port && !url.searchParams.has('stockage')) {
          url.searchParams.set('stockage', port);
        }
        if (companion.key && !url.searchParams.has('cle')) {
          url.searchParams.set('cle', companion.key);
        }
      } catch {
        // URL compagnon non valide ignorée
      }
    }
    url.hash = '';
    const publicWindow = window.open(url.toString(), 'insertech_ecran_public', 'popup,width=1280,height=720');
    if (!publicWindow) {
      showToast('La fenêtre a été bloquée par le navigateur. Autorisez les fenêtres surgissantes pour cette page.', 'warning');
    } else {
      publicWindowRef.current = publicWindow;
    }
  };

  useEffect(() => {
    if (IS_PUBLIC_WINDOW && typeof document !== 'undefined') {
      document.title = 'Écran Public — Insertech';
    }
  }, []);

  // Sauvegarde de secours et alerte avant fermeture
  useEffect(() => {
    if (IS_PUBLIC_WINDOW) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeEvent) {
        saveAutoSnapshot(activeEvent.id);
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeEvent?.id]);

  // États du réseau P2P local
  const [netStatus, setNetStatus] = useState<string>('Local uniquement');
  const [syncColor, setSyncColor] = useState<SyncIndicatorColor>(() => networkManager.getSyncIndicatorColor());
  const [sessionCode, setSessionCode] = useState<string>('');
  // Uniquement pour tablettes non-admin (écran d'arrivée et rôles terrain)
  const [showNetModal, setShowNetModal] = useState(false);
  const [proposedJoinCode, setProposedJoinCode] = useState('');
  const [mismatchedClientVersions, setMismatchedClientVersions] = useState<string[]>(() =>
    networkManager.getMismatchedClientVersions()
  );
  const [isUpdateBlocked, setIsUpdateBlocked] = useState<boolean>(() => networkManager.isUpdateBlocked());

  // États des mises à jour depuis GitHub Releases
  const currentVersion = getAppVersion();
  const [availableRelease, setAvailableRelease] = useState<ReleaseUpdateInfo | null>(null);
  const [isUpdateDismissed, setIsUpdateDismissed] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [kioskUpdaterAvailable, setKioskUpdaterAvailable] = useState<boolean>(false);
  const [isTriggeringX40Update, setIsTriggeringX40Update] = useState<boolean>(false);
  const [importBundle, setImportBundle] = useState<ImportPreviewBundle | null>(null);

  useEffect(() => {
    networkManager.onStatusChange = (status) => {
      setNetStatus(status);
      setSyncColor(networkManager.getSyncIndicatorColor());
      setIsUpdateBlocked(networkManager.isUpdateBlocked());
    };
    networkManager.onActiveEventsSync = (events) => setHostActiveEvents(events);
    networkManager.onNewMobileSession = (code) => {
      if (IS_TABLET) resetMobileSessionUiState(code);
    };
    networkManager.onClientVersionsChange = (versions) => setMismatchedClientVersions(versions);
    networkManager.onActivityStateChange = () => {
      setSyncColor(networkManager.getSyncIndicatorColor());
      setIsUpdateBlocked(networkManager.isUpdateBlocked());
    };

    if (IS_PUBLIC_WINDOW) {
      return () => {
        networkManager.onStatusChange = null;
        networkManager.onClientVersionsChange = null;
        networkManager.onActivityStateChange = null;
      };
    }
    const savedRole = localStorage.getItem('insertech_net_role');
    const savedCode = localStorage.getItem('insertech_net_session_code');
    const savedEventId = localStorage.getItem('insertech_net_event_id');

    const joinCode = readJoinCodeFromUrl();
    clearJoinCodeFromUrl();
    const isOwnHostCode = savedRole === 'host' && savedCode === joinCode;

    if (joinCode && !isOwnHostCode) {
      if (IS_TABLET) {
        setProposedJoinCode(joinCode);
        setShowNetModal(true);
      } else {
        showToast(TEXTE_NAVIGATEUR, 'warning');
      }
    } else if (savedRole && savedCode) {
      const hostEventId = localStorage.getItem('insertech_active_event_id') || savedEventId;
      if (savedRole === 'host' && hostEventId && !IS_TABLET) {
        networkManager
          .startHost(hostEventId, savedCode, true)
          .then((code) => setSessionCode(code))
          .catch(() => console.warn('Échec de la reprise de la session hôte.'));
      } else if (savedRole === 'client' && IS_TABLET) {
        networkManager
          .joinSession(savedCode, savedEventId || 'temp')
          .then(() => setSessionCode(savedCode))
          .catch(() => console.warn('Échec de la reprise de la session sur la tablette.'));
      }
    } else if (networkManager.sessionId) {
      setSessionCode(networkManager.sessionId);
    }

    return () => {
      networkManager.onStatusChange = null;
      networkManager.onActiveEventsSync = null;
      networkManager.onNewMobileSession = null;
      networkManager.onClientVersionsChange = null;
      networkManager.onActivityStateChange = null;
    };
  }, []);

  // Mises à jour : vérification uniquement à la demande, affichage 100% inline dans Système
  const handleManualUpdateCheck = async () => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    try {
      const res = await checkForUpdates();
      if (res.status === 'update_available') {
        clearReleaseDismissal();
        setAvailableRelease(res.release);
        setIsUpdateDismissed(false);
        if (activeEvent && isAdminSession) {
          if (effectiveWorkRole !== 'admin') {
            setWorkRole('admin');
            if (IS_TABLET) saveWorkRole('admin');
          }
          setCurrentTab('reglages');
          setSettingsRoute({ section: 'systeme', nonce: Date.now() });
        } else {
          setTowerCreateMode(false);
          setTowerHub('systeme');
        }
      } else if (res.status === 'up_to_date') {
        setAvailableRelease(null);
        showToast(`Vous utilisez déjà la dernière version (v${res.currentVersion}).`, 'info');
      } else if (res.status === 'rate_limited') {
        showToast('Limite de vérifications GitHub atteinte. Réessayez plus tard.', 'warning');
      } else {
        showToast('Impossible de vérifier les mises à jour hors ligne.', 'warning');
      }
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handlePostponeUpdate = () => {
    if (availableRelease) {
      postponeRelease(availableRelease.version);
      setIsUpdateDismissed(true);
      showToast('Rappel de mise à jour reporté de 24 h.', 'info');
    }
  };

  const handleIgnoreUpdate = () => {
    if (availableRelease) {
      ignoreRelease(availableRelease.version);
      setIsUpdateDismissed(true);
      showToast(`Version v${availableRelease.version} ignorée.`, 'info');
    }
  };

  useEffect(() => {
    if (IS_PUBLIC_WINDOW || !getCompanionEndpoint()) return;
    let cancelled = false;
    void fetchKioskSystemStatus().then((st) => {
      if (!cancelled && st.available && st.updates?.updaterInstalled) {
        setKioskUpdaterAvailable(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (IS_PUBLIC_WINDOW || !getCompanionEndpoint()) return;
    const busy = isUpdateBlocked || Boolean(sessionCode);
    void reportKioskSessionActivity(busy);
    if (!busy) return;
    const timer = window.setInterval(() => {
      void reportKioskSessionActivity(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isUpdateBlocked, sessionCode]);

  const handleTriggerUpdate = async () => {
    if (IS_TABLET && !isAdminSession) {
      showToast('Les mises à jour arrivent du PC hôte : sur le PC, pôle Réseau & Tablettes, « Mettre à jour les tablettes ».', 'info');
      return;
    }
    if (!availableRelease || isUpdateBlocked || Boolean(sessionCode)) return;
    if (kioskUpdaterAvailable) {
      setIsTriggeringX40Update(true);
      try {
        await sauvegarderMaintenant();
        const res = await triggerKioskUpdate('manual');
        if (!res.ok) {
          showToast(res.error || 'Impossible de lancer la mise à jour sur ce X40.', 'error');
          return;
        }
        showToast('Mise à jour X40 lancée. Suivez son état dans Système → Poste Kiosque X40.', 'info');
      } finally {
        setIsTriggeringX40Update(false);
      }
      return;
    }
    window.open(availableRelease.htmlUrl, '_blank', 'noopener,noreferrer');
  };

  // Depuis le menu principal, l'activité choisie est ouverte puis partagée en restant sur Réseau & Tablettes
  const handleStartHost = async (eventToHost: EventSettings | null = activeEvent) => {
    if (!eventToHost) return;
    if (eventToHost.id !== activeEvent?.id) {
      handleSelectPastEvent(eventToHost);
      if (isAdminSession && effectiveWorkRole === 'admin') {
        setCurrentTab('reglages');
        setSettingsRoute({ section: 'reseau', networkSubTab: 'lan', nonce: Date.now() });
      }
    }
    try {
      const code = await networkManager.startHost(eventToHost.id);
      setSessionCode(code);
    } catch {
      showToast('Impossible de démarrer la session hôte.', 'error');
    }
  };

  const resetMobileSessionUiState = (nextSessionCode = '') => {
    setMobileOnboarded(false);
    setAdminUnlocked(false);
    setWorkRole('accueil');
    setTabletMode(null);
    setIsModeLocked(false);
    setMobileVolunteerName('');
    setMobileTechId('');
    setActiveEvent(null);
    setHostActiveEvents([]);
    setShowRoleWizardStep(null);
    setShowNetModal(false);
    setSessionCode(nextSessionCode);
  };

  const handleLeaveSession = async () => {
    if (IS_TABLET) {
      if (isModeLocked) {
        showToast('Déverrouillez la tablette (code à 4 chiffres) avant de quitter l’événement.', 'warning');
        return;
      }
      const ok = await confirmDialog({
        title: 'Quitter cet événement ?',
        message: 'La tablette oublie le code et la clé : il faudra scanner à nouveau le QR du PC pour revenir.',
        confirmLabel: 'Quitter',
        tone: 'destructive'
      });
      if (!ok) return;
    }
    networkManager.leaveSession();
    if (IS_TABLET) {
      resetMobileSessionStorage();
      localStorage.removeItem('insertech_active_event_id');
      resetMobileSessionUiState('');
      return;
    }
    setSessionCode('');
    setShowNetModal(false);
  };

  // Le PC principal partage toujours l'activité qu'il affiche, même ouverte après le démarrage de la session
  useEffect(() => {
    if (activeEvent && !IS_PUBLIC_WINDOW) networkManager.setHostEvent(activeEvent.id);
  }, [activeEvent?.id]);

  const defaultTabFor = (type: EventSettings['type']) =>
    type === 'reparothon' || type === 'install_fest_linux' ? 'accueil' : type === 'kiosque_concours' ? 'pistes' : 'enregistrements';

  // Synchronisation et validation automatique de currentTab selon le type de matrice active et le rôle
  useEffect(() => {
    if (activeEvent) {
      const modeTab = IS_TABLET && !isAdminSession && tabletMode ? tabForMode(tabletMode) : null;
      if (IS_PUBLIC_WINDOW) {
        if (currentTab !== 'public') setCurrentTab('public');
      } else if (isAdminSession && effectiveWorkRole === 'admin') {
        if (!['direct', 'roles', 'reglages', 'public'].includes(currentTab)) {
          setCurrentTab('direct');
        }
      } else if (effectiveWorkRole === 'kiosque_formulaire') {
        if (currentTab !== 'formulaire') setCurrentTab('formulaire');
      } else if (modeTab) {
        if (currentTab !== modeTab) setCurrentTab(modeTab);
      } else if (IS_TABLET && !isAdminSession && currentTab === 'public') {
        setCurrentTab(defaultTabFor(activeEvent.type));
      } else if (activeEvent.type === 'reparothon' || activeEvent.type === 'install_fest_linux') {
        if (!['accueil', 'techniciens', 'public'].includes(currentTab)) {
          setCurrentTab('accueil');
        }
      } else if (activeEvent.type === 'kiosque_concours') {
        const allowed = effectiveWorkRole === 'admin' ? ['pistes', 'participants', 'tirage', 'public'] : ['pistes', 'participants'];
        if (!allowed.includes(currentTab)) {
          setCurrentTab('pistes');
        }
      } else {
        if (!['enregistrements', 'bilan', 'public'].includes(currentTab)) {
          setCurrentTab('enregistrements');
        }
      }
    }
  }, [activeEvent?.id, activeEvent?.type, currentTab, tabletMode, isAdminSession, effectiveWorkRole]);

  // Tablette : garder une copie du code reçu du PC, pour déverrouiller même hors de portée du PC
  const eventPinLock = readEventPinLock(activeEvent);
  useEffect(() => {
    if (IS_TABLET && eventPinLock) storePinCopy(eventPinLock);
  }, [eventPinLock?.empreinte]);

  const handleLockMode = () => {
    if (!canLockWorkRole(effectiveWorkRole)) {
      showToast("Seul le Kiosque d'inscription peut être verrouillé.", 'warning');
      return;
    }
    saveLocked(true);
    setIsModeLocked(true);
    showToast('Kiosque verrouillé. Maintenez le cadenas 2 secondes pour déverrouiller.', 'info');
  };

  const isPublicScreenMode = IS_TABLET && tabletMode === 'ecran_public' && Boolean(activeEvent);
  useEffect(() => {
    if (!IS_TABLET) return;
    if (isModeLocked) {
      pleinEcran(true);
      garderEcranAllume(true);
      epingler();
    } else {
      pleinEcran(isPublicScreenMode);
      desepingler();
      garderEcranAllume(isPublicScreenMode || Boolean(sessionCode));
    }
  }, [isModeLocked, sessionCode, isPublicScreenMode]);

  useEffect(() => {
    if (IS_TABLET) bloquerPaysage(isLandscapeLocked || isPublicScreenMode);
  }, [isLandscapeLocked, isPublicScreenMode]);

  // Bouton Retour d'Android
  const backStateRef = useRef({ isModeLocked, tabletMode, hasEvent: false });
  backStateRef.current = { isModeLocked, tabletMode, hasEvent: Boolean(activeEvent) };
  useEffect(() => {
    if (!IS_TABLET) return;
    let asking = false;
    return onBoutonRetour(async () => {
      const state = backStateRef.current;
      if (state.isModeLocked) return;
      const openDialog = document.querySelector('dialog[open]');
      if (openDialog) {
        openDialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        return;
      }
      if (asking) return;
      if (state.hasEvent && state.tabletMode) {
        saveMode(null);
        setTabletMode(null);
        return;
      }
      asking = true;
      try {
        const quit = await confirmDialog({
          title: "Quitter l'application ?",
          message: 'La tablette ne recevra plus les données du PC hôte tant que l’application est fermée.',
          confirmLabel: 'Quitter',
          cancelLabel: 'Rester'
        });
        if (quit) quitterApplication();
      } finally {
        asking = false;
      }
    });
  }, []);

  // Tablette : étapes d'une mise à jour envoyée par le PC hôte
  useEffect(() => {
    if (!IS_TABLET) return;
    networkManager.onMajTablette = (texte) => showToast(texte, 'info');
    return () => {
      networkManager.onMajTablette = null;
    };
  }, []);

  // QR du PC lu par l'appareil photo Samsung
  const sessionCodeRef = useRef('');
  sessionCodeRef.current = sessionCode;
  useEffect(() => {
    if (!IS_TABLET) return;
    let dernier = '';
    return onLienOuvert(async (url) => {
      if (url === dernier) return;
      dernier = url;
      const lien = parseJoinLink(url);
      if (!lien) {
        showToast(TEXTE_QR_INCONNU, 'warning');
        return;
      }
      const actuel = sessionCodeRef.current;
      if (actuel === lien.code && networkManager.getSessionKey() === lien.cle) return;
      if (backStateRef.current.isModeLocked) {
        showToast('Déverrouillez la tablette (code à 4 chiffres) avant de changer d’événement.', 'warning');
        return;
      }
      if (actuel) {
        const ok = await confirmDialog({
          title: 'Changer d’événement ?',
          message: `Cette tablette quitte la session ${actuel} pour rejoindre ${lien.code}${lien.nom ? ` (${lien.nom})` : ''}.`,
          confirmLabel: 'Rejoindre'
        });
        if (!ok) return;
      }
      try {
        await rejoindreAvecLien(lien);
        setSessionCode(lien.code);
        showToast('Tablette prête : en attente du PC hôte.', 'success');
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Impossible de rejoindre la session.', 'error');
      }
    });
  }, []);

  const handleUnlocked = () => {
    saveLocked(false);
    setIsModeLocked(false);
    setShowPinDialog(false);
    showToast('Tablette déverrouillée.', 'success');
  };

  // Réglage d'un événement : synchronisé sans ouvrir de force l'événement si on est sur la Tour de contrôle
  const handleSaveEventSettings = async (updated: EventSettings) => {
    await networkManager.writeToDatabase('events', 'put', updated);
    setActiveEvent((prev) => (prev && prev.id === updated.id ? updated : prev));
    await loadPastEvents();
  };

  const loadPastEvents = async () => {
    try {
      const allEvents = await db.events.toArray();
      setPastEvents(allEvents.sort((a, b) => b.createdAt - a.createdAt));
    } catch (e) {
      console.error(e);
    }
  };

  const initApp = async () => {
    setIsLoading(true);
    if (!IS_PUBLIC_WINDOW) {
      const restored = await restoreFromSqliteIfEmpty();
      if (restored > 0) {
        showToast(
          `${restored} activité${restored > 1 ? 's' : ''} restaurée${restored > 1 ? 's' : ''} depuis la sauvegarde SQLite.`,
          'success'
        );
      }
      startSqliteBackup();
    }
    await loadPastEvents();

    const savedEventId = localStorage.getItem('insertech_active_event_id');
    if (savedEventId) {
      try {
        const event = await db.events.get(savedEventId);
        if (event) {
          setActiveEvent(event);
        }
      } catch (e) {
        console.error(e);
      }
    }
    setIsLoading(false);
  };

  useEffect(() => {
    initApp();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeEvent?.id]);

  useEffect(() => {
    const unsubscribe = registerSyncListener(() => {
      loadPastEvents();
      const savedId = localStorage.getItem('insertech_active_event_id');
      if (savedId) {
        db.events.get(savedId).then((evt) => {
          if (evt) setActiveEvent(evt);
        });
      } else {
        setActiveEvent(null);
      }
    });

    return () => unsubscribe();
  }, []);

  // CRÉATION D'UN ÉVÉNEMENT
  const handleCreateEvent = async (settings: Omit<EventSettings, 'id' | 'createdAt'>) => {
    const defaultLock = settings.extraData?.verrouillage
      ? settings.extraData.verrouillage
      : await createDefaultPinLock();
    const newEvent: EventSettings = {
      ...settings,
      extraData: { ...(settings.extraData || {}), verrouillage: defaultLock },
      id: 'evt-' + Math.random().toString(36).substring(2, 11),
      createdAt: Date.now()
    };

    try {
      if (networkManager.role === 'client') {
        await networkManager.writeToDatabase('events', 'put', newEvent);
      } else {
        await db.events.add(newEvent);
      }

      localStorage.setItem('insertech_active_event_id', newEvent.id);
      setTowerCreateMode(false);
      setSettingsRoute(null);
      setActiveEvent(newEvent);

      if (isAdminSession && effectiveWorkRole === 'admin') {
        setCurrentTab('direct');
      } else if (newEvent.type === 'reparothon' || newEvent.type === 'install_fest_linux') {
        setCurrentTab('accueil');
      } else if (newEvent.type === 'kiosque_concours') {
        setCurrentTab('pistes');
      } else {
        setCurrentTab('enregistrements');
      }

      await loadPastEvents();
      notifySync();
    } catch (e) {
      console.error(e);
      const detail = e instanceof Error ? e.message : String(e);
      showToast(`Impossible de créer l'activité : ${detail}`, 'error');
    }
  };

  // CHARGER UN ÉVÉNEMENT EXISTANT
  const handleSelectPastEvent = (event: EventSettings) => {
    if (IS_TABLET && networkManager.role === 'client') networkManager.selectEvent(event.id);
    localStorage.setItem('insertech_active_event_id', event.id);
    setTowerCreateMode(false);
    setSettingsRoute(null);
    setActiveEvent(event);
    if (isAdminSession && effectiveWorkRole === 'admin') {
      setCurrentTab('direct');
    } else if (effectiveWorkRole === 'kiosque_formulaire') {
      setCurrentTab('formulaire');
    } else if (event.type === 'reparothon' || event.type === 'install_fest_linux') {
      setCurrentTab('accueil');
    } else if (event.type === 'kiosque_concours') {
      setCurrentTab('pistes');
    } else {
      setCurrentTab('enregistrements');
    }
    notifySync();
  };

  const handleChangeEventStatus = async (evt: EventSettings, status: EventStatus) => {
    const updated: EventSettings = { ...evt, status };
    await networkManager.writeToDatabase('events', 'put', updated);
    if (activeEvent?.id === evt.id) setActiveEvent(updated);
    await loadPastEvents();
  };

  const handleSwitchAdminRole = (role: WorkRole, techId?: string) => {
    setWorkRole(role);
    if (IS_TABLET) saveWorkRole(role);
    if (techId) setMobileTechId(techId);
    if (activeEvent) {
      setCurrentTab(role === 'kiosque_formulaire' ? 'formulaire' : defaultTabFor(activeEvent.type));
    }
  };

  const handleReturnToAdmin = () => {
    setWorkRole('admin');
    if (IS_TABLET) saveWorkRole('admin');
    setCurrentTab('direct');
  };

  // QUITTER L'ÉVÉNEMENT (retour à la Tour de contrôle)
  const handleLeaveEvent = () => {
    if (IS_TABLET && isModeLocked) return;
    localStorage.removeItem('insertech_active_event_id');
    setSettingsRoute(null);
    setActiveEvent(null);
    notifySync();
  };

  // SUPPRIMER UN ÉVÉNEMENT DE L'HISTORIQUE
  const handleDeleteEvent = async (id: string) => {
    try {
      await db.transaction('rw', [db.events, db.tickets, db.technicians, db.participants, db.attendees], async () => {
        await db.events.delete(id);
        await db.tickets.where('eventId').equals(id).delete();
        await db.technicians.where('eventId').equals(id).delete();
        await db.participants.where('eventId').equals(id).delete();
        await db.attendees.where('eventId').equals(id).delete();
      });

      if (activeEvent && activeEvent.id === id) {
        localStorage.removeItem('insertech_active_event_id');
        setActiveEvent(null);
      }

      await loadPastEvents();
      notifySync();
    } catch (e) {
      console.error(e);
    }
  };

  // EXPORTER LES DONNÉES : route directement vers Données & Impact → Rapport d'impact (inline)
  const handleExportData = () => {
    if (!activeEvent || !isAdminSession) return;
    if (effectiveWorkRole !== 'admin') {
      setWorkRole('admin');
      if (IS_TABLET) saveWorkRole('admin');
    }
    setCurrentTab('reglages');
    setSettingsRoute({
      section: 'donnees',
      dataSubTab: 'impact',
      dataScopeId: activeEvent.id,
      nonce: Date.now()
    });
  };

  // IMPORTATION UNIFIÉE : affiche ImportPreviewPanel inline dans Données & Impact → Import & Export
  const handleUnifiedImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const existingEvents = await db.events.toArray();
    const bundle = await parseImportFile(file, existingEvents);
    setImportBundle(bundle);

    if (activeEvent && isAdminSession) {
      if (effectiveWorkRole !== 'admin') {
        setWorkRole('admin');
        if (IS_TABLET) saveWorkRole('admin');
      }
      setCurrentTab('reglages');
      setSettingsRoute({
        section: 'donnees',
        dataSubTab: 'import_export',
        dataScopeId: activeEvent.id,
        nonce: Date.now()
      });
    } else {
      setTowerCreateMode(false);
      setTowerDataSubTab('import_export');
      setTowerHub('donnees');
    }
  };

  const handleImportCommitted = async (result: ImportCommitResult) => {
    setImportBundle(null);
    await loadPastEvents();
    const parts: string[] = [];
    if (result.createdCount > 0) {
      parts.push(`${result.createdCount} événement${result.createdCount > 1 ? 's' : ''} créé${result.createdCount > 1 ? 's' : ''}`);
    }
    if (result.mergedCount > 0) {
      parts.push(`${result.mergedCount} événement${result.mergedCount > 1 ? 's' : ''} mis à jour`);
    }
    const summaryLabel = parts.join(' et ') || 'Importation terminée';
    showToast(
      `${summaryLabel} (${result.totalAddedRecords} fiche${result.totalAddedRecords > 1 ? 's' : ''} ajoutée${result.totalAddedRecords > 1 ? 's' : ''}).`,
      'success'
    );

    if (result.lastEvent && result.createdCount + result.mergedCount === 1) {
      handleSelectPastEvent(result.lastEvent);
    } else if (activeEvent) {
      const refreshed = await db.events.get(activeEvent.id);
      if (refreshed) setActiveEvent(refreshed);
    } else if (result.createdCount + result.mergedCount > 0) {
      setTowerCreateMode(false);
      setTowerHub('evenements');
    }
  };

  // Modale réseau STRICTEMENT réservée aux tablettes non-admin (écran d'arrivée et rôles terrain)
  const renderTabletNetModal = () => {
    if (!IS_TABLET || isAdminSession) return null;
    return (
      <Modal
        isOpen={showNetModal}
        onClose={() => setShowNetModal(false)}
        title="Réseau local"
        icon={Wifi}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 font-sans text-xs text-app-text-muted">
          <div className="bg-app-surface-subtle border border-app-card-border p-3.5 rounded-xl space-y-1">
            <div className="text-micro font-semibold text-app-text-muted">Statut réseau actuel</div>
            <div className="font-semibold text-app-text text-sm flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${sessionCode ? 'bg-success animate-pulse' : 'bg-danger'}`}
                aria-hidden="true"
              ></span>
              <span>{netStatus}</span>
            </div>
          </div>

          {mismatchedClientVersions.map((clientVer) => (
            <div
              key={clientVer}
              role="status"
              className="p-2.5 rounded-xl border bg-warning-soft border-warning-border text-warning text-xs font-semibold flex items-center gap-2"
            >
              <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
              <span>{`Tablette en ${clientVer}, PC en ${currentVersion}`}</span>
            </div>
          ))}

          <PanneauTablette
            sessionCode={sessionCode}
            netStatus={netStatus}
            codePropose={proposedJoinCode}
            onJoined={(code) => setSessionCode(code)}
            onLeave={handleLeaveSession}
          />
        </div>
      </Modal>
    );
  };

  const allKnownEvents = pastEvents.length > 0 ? pastEvents : activeEvent ? [activeEvent] : [];
  const eventSummaries = useAllEventsLiveSummaries(allKnownEvents);
  const otherAlertsCount = otherActiveAlertsCount(eventSummaries, activeEvent?.id);
  const currentAlertsCount = activeEvent ? (eventSummaries[activeEvent.id]?.alerts.length ?? 0) : 0;

  if (isLoading) {
    return (
      <div className="h-dvh bg-app-bg flex flex-col items-center justify-center text-app-text space-y-4">
        <div
          className="w-10 h-10 rounded-full border-4 border-app-primary-ink border-t-transparent animate-spin"
          aria-hidden="true"
        ></div>
        <p className="font-sans font-medium text-sm text-app-text-muted">Chargement de l'environnement Insertech…</p>
      </div>
    );
  }

  // Tablette / Mobile (non-admin) : onboarding guidé en 4 étapes
  if (activeEvent && IS_TABLET && !isAdminSession && (!mobileOnboarded || showRoleWizardStep !== null)) {
    const livePastEvents = pastEvents.filter((evt) => evt.id === activeEvent.id || resolveEventStatus(evt) === 'en_cours');
    const selectableEvents =
      hostActiveEvents.length > 0
        ? hostActiveEvents
        : livePastEvents.length > 0
          ? livePastEvents
          : [activeEvent];
    return (
      <>
        <MobileOnboardingWizard
          key={`${sessionCode || 'local'}-${showRoleWizardStep || 'init'}`}
          activeEvents={selectableEvents}
          selectedEvent={activeEvent}
          onSelectEvent={(evt) => handleSelectPastEvent(evt)}
          initialStep={showRoleWizardStep ?? undefined}
          onComplete={({ event: chosenEvent, role, volunteerName, techId }) => {
            if (role === 'admin') {
              saveAdminUnlocked(true);
              setAdminUnlocked(true);
            }
            handleSelectPastEvent(chosenEvent);
            setWorkRole(role);
            saveWorkRole(role);
            setMobileVolunteerName(volunteerName);
            if (techId) setMobileTechId(techId);
            const nextMode: ModeUsage = role === 'kiosque_formulaire' ? 'kiosque_formulaire' : 'animateur';
            saveMode(nextMode);
            setTabletMode(nextMode);
            setCurrentTab(
              role === 'admin'
                ? 'direct'
                : role === 'kiosque_formulaire'
                  ? 'formulaire'
                  : defaultTabFor(chosenEvent.type)
            );
            const token = buildMobileSessionToken(
              sessionCode || localStorage.getItem('insertech_net_session_code'),
              networkManager.getSessionKey() || localStorage.getItem('insertech_net_session_key')
            );
            saveMobileOnboardedSession(token);
            saveMobileOnboarded(true);
            setMobileOnboarded(true);
            setShowRoleWizardStep(null);
            if (networkManager.role === 'client') {
              const label =
                role === 'kiosque_formulaire'
                  ? 'Kiosque'
                  : `${volunteerName} · ${WORK_ROLE_LABELS[role]}`.slice(0, 40);
              void networkManager.renommerTablette(label).catch(() => {});
            }
          }}
          onLeaveSession={handleLeaveEvent}
        />
        {renderTabletNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}
      </>
    );
  }

  // Rendu d'un événement actif
  if (activeEvent) {
    const renderMatrix = (forcedTab?: string, isPublicPreview = false) => {
      const effectiveTab = forcedTab ?? currentTab;
      if (activeEvent.type === 'reparothon') {
        return (
          <ReparothonMatrix
            event={activeEvent}
            activeTab={effectiveTab as any}
            workRole={effectiveWorkRole}
            preselectedTechId={mobileTechId}
            onTabChange={setCurrentTab}
          />
        );
      }
      if (activeEvent.type === 'kiosque_concours') {
        return (
          <TeardownMatrix
            key={activeEvent.id}
            event={activeEvent}
            activeTab={effectiveTab as any}
            workRole={effectiveWorkRole}
            judgeId={IS_TABLET ? getOrCreateJudgeDeviceId() : 'laptop-admin'}
            judgeName={IS_TABLET ? mobileVolunteerName || 'Animateur Juge' : 'Laptop Admin'}
            onTabChange={setCurrentTab}
            onTabBadgesChange={setTabBadges}
            isPublicPreview={isPublicPreview}
          />
        );
      }
      if (activeEvent.type === 'install_fest_linux') {
        return <InstallFestMatrix key={activeEvent.id} event={activeEvent} activeTab={effectiveTab as any} />;
      }
      return <GenericMatrix event={activeEvent} activeTab={effectiveTab as any} workRole={effectiveWorkRole} />;
    };

    const showUnifiedAdminBody = isAdminSession && effectiveWorkRole === 'admin' && !IS_PUBLIC_WINDOW;

    const handleHeaderNetworkClick = () => {
      if (isAdminSession) {
        if (effectiveWorkRole !== 'admin') {
          setWorkRole('admin');
          if (IS_TABLET) saveWorkRole('admin');
        }
        setCurrentTab('reglages');
        setSettingsRoute({ section: 'reseau', networkSubTab: 'lan', nonce: Date.now() });
      } else {
        setShowNetModal(true);
      }
    };

    return (
      <>
        <DashboardShell
          event={activeEvent}
          onSelectEvent={handleSelectPastEvent}
          currentTab={currentTab}
          onTabChange={setCurrentTab}
          tabBadges={tabBadges}
          onLeaveEvent={handleLeaveEvent}
          onExportData={handleExportData}
          netStatus={netStatus}
          sessionCode={sessionCode}
          onOpenNetModal={handleHeaderNetworkClick}
          onOpenPublicWindow={handleOpenPublicWindow}
          sqliteStatus={sqliteStatus.status}
          sqliteSavedAt={sqliteStatus.at}
          fileBackupState={sqliteStatus.status === 'unavailable' ? fileBackupState : 'unsupported'}
          fileBackupName={fileBackupName}
          onFileBackupClick={handleFileBackupClick}
          mismatchedClientVersions={mismatchedClientVersions}
          currentVersion={currentVersion}
          isPublicWindow={IS_PUBLIC_WINDOW}
          isNetworkClient={networkManager.role === 'client'}
          isLightTheme={isLightTheme}
          onToggleTheme={() => setIsLightTheme(!isLightTheme)}
          workRole={effectiveWorkRole}
          isMobileDevice={IS_TABLET}
          syncColor={syncColor}
          onOpenRolePicker={() => setShowRoleWizardStep(hostActiveEvents.length > 1 ? 'event' : 'role')}
          onLockScreen={isAdminSession ? () => setIsLaptopLocked(true) : undefined}
          hideNavigation={IS_TABLET && isModeLocked}
          isAdminSession={isAdminSession}
          activeViewRole={effectiveWorkRole}
          onReturnToAdmin={isAdminSession && effectiveWorkRole !== 'admin' ? handleReturnToAdmin : undefined}
          onCreateNewEvent={() => {
            handleLeaveEvent();
            setTowerHub('evenements');
            setTowerCreateMode(true);
          }}
          otherEventsAlertCount={otherAlertsCount}
          currentEventAlertCount={currentAlertsCount}
          allEvents={allKnownEvents}
          eventSummaries={eventSummaries}
          isPublicFullscreenMode={isPublicFullscreenMode}
          onExitPublicFullscreen={() => setIsPublicFullscreenMode(false)}
          modeControls={
            IS_TABLET ? (
              <ModeControls
                locked={isModeLocked}
                canLock={canLockWorkRole(effectiveWorkRole)}
                onLock={handleLockMode}
                onRequestUnlock={() => setShowPinDialog(true)}
              />
            ) : null
          }
        >
          {showUnifiedAdminBody ? (
            <>
              {currentTab === 'direct' && (
                <AdminDirectView
                  event={activeEvent}
                  requestedSection={requestedDirectSection}
                  onClearRequestedSection={() => setRequestedDirectSection(null)}
                  onSwitchRole={(role) => handleSwitchAdminRole(role)}
                  onUpdateEvent={handleSaveEventSettings}
                />
              )}
              {currentTab === 'roles' && (
                <AdminRoleSwitcherView event={activeEvent} onSwitchRole={handleSwitchAdminRole} />
              )}
              {currentTab === 'reglages' && (
                <AdminSettingsHub
                  event={activeEvent}
                  allEvents={allKnownEvents}
                  onSaveEvent={handleSaveEventSettings}
                  onDeleteEvent={handleDeleteEvent}
                  requestedRoute={settingsRoute}
                  importBundle={importBundle}
                  onCancelImport={() => setImportBundle(null)}
                  onImportCommitted={handleImportCommitted}
                  onTriggerImport={() => jsonImportRef.current?.click()}
                  onCreateEventFromRestarters={handleCreateEvent}
                  sqliteStatus={sqliteStatus.status}
                  sqliteSavedAt={sqliteStatus.at}
                  fileBackupState={sqliteStatus.status === 'unavailable' ? fileBackupState : 'unsupported'}
                  onFileBackupClick={handleFileBackupClick}
                  onStartHost={handleStartHost}
                  onLeaveSession={handleLeaveSession}
                  onJoinedSession={(code) => setSessionCode(code)}
                  netStatus={netStatus}
                  sessionCode={sessionCode}
                  syncColor={syncColor}
                  proposedJoinCode={proposedJoinCode}
                  mismatchedClientVersions={mismatchedClientVersions}
                  deferredPwaPrompt={deferredPwaPrompt}
                  onInstallPwa={handleInstallPwa}
                  isStandalonePwa={isStandalonePwa}
                  isLightTheme={isLightTheme}
                  onToggleTheme={() => setIsLightTheme(!isLightTheme)}
                  currentVersion={currentVersion}
                  availableRelease={availableRelease}
                  isUpdateDismissed={isUpdateDismissed}
                  isCheckingUpdate={isCheckingUpdate}
                  onCheckUpdates={handleManualUpdateCheck}
                  isUpdateBlocked={isUpdateBlocked || Boolean(sessionCode)}
                  onPostponeUpdate={handlePostponeUpdate}
                  onIgnoreUpdate={handleIgnoreUpdate}
                  onTriggerUpdate={handleTriggerUpdate}
                  isX40AutoUpdate={kioskUpdaterAvailable}
                  isUpdatingX40={isTriggeringX40Update}
                  onOpenPublicWindow={handleOpenPublicWindow}
                  isMobileDevice={IS_TABLET}
                />
              )}
              {currentTab === 'public' &&
                (isPublicFullscreenMode ? (
                  renderMatrix('public')
                ) : (
                  <AdminPublicControlView
                    event={activeEvent}
                    isMobileDevice={IS_TABLET || isNarrowViewport}
                    canOpenProjectorWindow={!IS_TABLET && networkManager.role !== 'client'}
                    isLightTheme={isLightTheme}
                    onToggleTheme={() => setIsLightTheme(!isLightTheme)}
                    onOpenPublicWindow={handleOpenPublicWindow}
                    onEnterFullscreen={() => setIsPublicFullscreenMode(true)}
                  >
                    {renderMatrix('public', true)}
                  </AdminPublicControlView>
                ))}
            </>
          ) : (
            renderMatrix()
          )}
        </DashboardShell>

        {renderTabletNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}

        <input
          ref={jsonImportRef}
          id="activeEventImport"
          type="file"
          accept={fileAccept('.xlsx,.xls,.csv,.json,.md,.tex,.latex')}
          onChange={handleUnifiedImport}
          className="hidden"
          aria-label="Importer un fichier Odoo, Excel, CSV ou JSON"
        />

        <PinDialog
          isOpen={showPinDialog || isLaptopLocked}
          pinLock={getEffectivePinLock(activeEvent)}
          eventId={activeEvent?.id}
          onClose={() => {
            setShowPinDialog(false);
            setIsLaptopLocked(false);
          }}
          onUnlocked={() => {
            if (isLaptopLocked) {
              setIsLaptopLocked(false);
              showToast('Poste administrateur déverrouillé.', 'success');
            } else {
              handleUnlocked();
            }
          }}
        />
      </>
    );
  }

  // Tablette / Mobile (non-admin) : l'accueil sert à rejoindre l'activité du PC hôte, ou passer en Mode Administrateur
  if (IS_TABLET && !isAdminSession) {
    const availableEvents = sessionCode
      ? hostActiveEvents
      : hostActiveEvents.length > 0
        ? hostActiveEvents
        : pastEvents;
    const qrEventName = networkManager.getEventNom();
    const renderReturnToEvents = (label: string) =>
      availableEvents.length > 0 ? (
        <div className="space-y-2 text-left pt-1">
          <p className="text-micro font-semibold text-app-text-muted text-center">{label}</p>
          <div className="space-y-2">
            {availableEvents.map((evt) => (
              <Button
                key={evt.id}
                variant="primary"
                size="lg"
                onClick={() => {
                  setShowRoleWizardStep(null);
                  handleSelectPastEvent(evt);
                }}
                className="w-full !justify-between text-left"
              >
                <div className="min-w-0">
                  <div className="truncate font-bold">{evt.name}</div>
                  {(evt.date || evt.location) && (
                    <div className="text-micro font-normal opacity-85 truncate">
                      {[evt.date, evt.location].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </div>
                <ArrowRight size={18} className="shrink-0" aria-hidden="true" />
              </Button>
            ))}
          </div>
        </div>
      ) : null;

    return (
      <div className="h-dvh bg-app-bg text-app-text flex flex-col overflow-hidden safe-pt relative">
        {holidayHomeEnabled && <HolidaySnowLayer density="subtle" />}
        {holidayHomeEnabled && (
          <div className="relative shrink-0 h-0 z-30">
            <HolidayGarlandBar variant="compact" />
          </div>
        )}
        <ScrollZone
          as="main"
          kind="page"
          className={`relative z-10 flex-1 w-full max-w-xl mx-auto px-3 sm:px-8 pt-6 sm:pt-8 pb-3 sm:pb-8 court:pt-4 court:pb-2 flex flex-col justify-center-safe gap-4 court:gap-2 ${holidayHomeEnabled ? 'holiday-glass-surface' : ''}`}
        >
          <div className="flex items-center justify-between gap-2.5 sm:gap-3.5 min-w-0">
            <BrandLogo size="md" alt="Insertech" />
            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle isLightTheme={isLightTheme} onToggle={() => setIsLightTheme(!isLightTheme)} />
              <VolunteerSurveyButton iconOnly />
            </div>
          </div>
          <Card as="section" aria-labelledby="join-title" padding="lg" className="space-y-3 court:space-y-2 text-center">
            <h2 id="join-title" className="font-display font-bold text-lg sm:text-xl court:text-base">
              Rejoindre un événement
            </h2>
            <p className="text-xs sm:text-sm text-app-text-muted court:hidden">
              Connectez cet appareil à une activité du PC hôte, ou passez en mode Administrateur.
            </p>
            {sessionCode ? (
              <>
                <p role="status" className="text-sm font-semibold text-app-primary-ink">
                  {availableEvents.length > 0
                    ? `Connectée à la session ${sessionCode}. Choisissez une activité active pour y revenir :`
                    : `Connectée à la session ${sessionCode}. En attente de l'activité du PC hôte…`}
                </p>
                {availableEvents.length === 0 && (
                  <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center gap-3 text-left">
                    <div
                      className="w-4 h-4 rounded-full border-2 border-app-primary-ink border-t-transparent animate-spin shrink-0"
                      aria-hidden="true"
                    ></div>
                    <div className="min-w-0 space-y-0.5">
                      {qrEventName && <p className="text-xs font-bold text-app-text leading-snug">{qrEventName}</p>}
                      <p className="text-xs text-app-text-muted leading-snug">
                        L'identification s'ouvrira automatiquement dès la connexion au PC hôte.
                      </p>
                    </div>
                  </div>
                )}
                {renderReturnToEvents(
                  availableEvents.length > 1 ? 'Sessions actives sur le PC hôte' : 'Session active sur le PC hôte'
                )}
                <Button
                  variant={availableEvents.length > 0 ? 'secondary' : 'primary'}
                  size="lg"
                  onClick={() => setShowNetModal(true)}
                  className="w-full"
                >
                  <Wifi size={16} aria-hidden="true" />
                  <span>Voir la connexion</span>
                </Button>
              </>
            ) : (
              <>
                {renderReturnToEvents(
                  availableEvents.length > 1 ? 'Revenir dans une activité active' : 'Revenir dans l’activité active'
                )}
                <RejoindreEvenement codePropose={proposedJoinCode} onJoined={(code) => setSessionCode(code)} />
              </>
            )}
            <div className="pt-2 border-t border-app-card-border">
              <Button
                variant="subtle"
                size="md"
                onClick={() => setShowMobileAdminPin(true)}
                className="w-full"
              >
                <ShieldCheck size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Mode Administrateur (PIN)</span>
              </Button>
            </div>
          </Card>
          <p className="text-center text-micro text-app-text-muted court:hidden">v{currentVersion}</p>
        </ScrollZone>
        <PinDialog
          isOpen={showMobileAdminPin}
          pinLock={getEffectivePinLock(availableEvents[0])}
          eventId={availableEvents[0]?.id}
          onClose={() => setShowMobileAdminPin(false)}
          onUnlocked={() => {
            setShowMobileAdminPin(false);
            saveAdminUnlocked(true);
            setAdminUnlocked(true);
            saveWorkRole('admin');
            setWorkRole('admin');
          }}
        />
        {renderTabletNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}
      </div>
    );
  }

  // Espace Administrateur persistant (Tour de contrôle 5 pôles, 100% sans modales)
  return (
    <>
      <AdminControlTower
        events={allKnownEvents}
        summaries={eventSummaries}
        activeHub={towerHub}
        onSelectHub={setTowerHub}
        isCreateMode={towerCreateMode}
        onSetCreateMode={setTowerCreateMode}
        onOpenEvent={handleSelectPastEvent}
        onCreateEvent={handleCreateEvent}
        onSaveEvent={handleSaveEventSettings}
        onChangeStatus={handleChangeEventStatus}
        onDeleteEvent={handleDeleteEvent}
        onOpenImpactReport={(evt) => {
          setTowerCreateMode(false);
          setTowerDataScopeId(evt.id);
          setTowerDataSubTab('impact');
          setTowerHub('donnees');
        }}
        dataSubTab={towerDataSubTab}
        dataScopeId={towerDataScopeId}
        importBundle={importBundle}
        onCancelImport={() => setImportBundle(null)}
        onImportCommitted={handleImportCommitted}
        onTriggerFileImport={() => jsonImportRef.current?.click()}
        sqliteStatus={sqliteStatus.status}
        sqliteSavedAt={sqliteStatus.at}
        networkSubTab={towerNetworkSubTab}
        onOpenNetworkHub={() => {
          setTowerCreateMode(false);
          setTowerNetworkSubTab('lan');
          setTowerHub('reseau');
        }}
        netStatus={netStatus}
        sessionCode={sessionCode}
        syncColor={syncColor}
        proposedJoinCode={proposedJoinCode}
        onStartHost={handleStartHost}
        onLeaveSession={handleLeaveSession}
        onJoinedSession={(code) => setSessionCode(code)}
        deferredPwaPrompt={deferredPwaPrompt}
        onInstallPwa={handleInstallPwa}
        isStandalonePwa={isStandalonePwa}
        mismatchedClientVersions={mismatchedClientVersions}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme(!isLightTheme)}
        onCheckUpdates={handleManualUpdateCheck}
        isCheckingUpdate={isCheckingUpdate}
        availableRelease={availableRelease}
        isUpdateDismissed={isUpdateDismissed}
        isUpdateBlocked={isUpdateBlocked || Boolean(sessionCode)}
        onPostponeUpdate={handlePostponeUpdate}
        onIgnoreUpdate={handleIgnoreUpdate}
        onTriggerUpdate={handleTriggerUpdate}
        isX40AutoUpdate={kioskUpdaterAvailable}
        isUpdatingX40={isTriggeringX40Update}
        onOpenPublicWindow={handleOpenPublicWindow}
        currentVersion={currentVersion}
        isMobileDevice={IS_TABLET}
        onExitAdminMode={
          IS_TABLET
            ? () => {
                saveAdminUnlocked(false);
                setAdminUnlocked(false);
                saveWorkRole('accueil');
                setWorkRole('accueil');
              }
            : undefined
        }
      />

      <input
        ref={jsonImportRef}
        id="jsonImport"
        type="file"
        accept={fileAccept('.xlsx,.xls,.csv,.json,.md,.tex,.latex')}
        onChange={handleUnifiedImport}
        className="hidden"
        aria-label="Importer un fichier Odoo, Excel, CSV ou JSON"
      />

      {IS_TABLET && <TabletUpdateOverlay />}
    </>
  );
}
