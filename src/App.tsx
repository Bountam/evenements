import React, { useState, useEffect, useRef } from 'react';
import { EventSettings, EventStatus, EventType, WorkRole } from './types';
import { db, notifySync, registerSyncListener, clearAllData, saveAutoSnapshot } from './db';
import { SqliteBackupStatus, getCompanionEndpoint, getSqliteBackupStatus, onSqliteBackupStatus, restoreFromSqliteIfEmpty, sauvegarderMaintenant, startSqliteBackup } from './utils/sqliteBackup';
import { fetchKioskSystemStatus, reportKioskSessionActivity, triggerKioskUpdate } from './services/kioskSystemService';
import { FileBackupState, buildEventBackup, enableFileBackup, getFileBackupName, getFileBackupState, requestPersistentStorage, writeFileBackup } from './utils/backupFile';
import {
  ReleaseUpdateInfo,
  checkForUpdates,
  clearReleaseDismissal,
  getAppVersion,
  ignoreRelease,
  isReleaseDismissed,
  postponeRelease
} from './utils/updateCheck';
import { networkManager, type SyncIndicatorColor } from './network';
import { startScreenWakeLock } from './utils/wakeLock';
import { initVirtualKeyboardObserver } from './utils/virtualKeyboard';
import MatrixSelector from './components/MatrixSelector';
import DashboardShell from './components/DashboardShell';
import ReparothonMatrix from './components/matrices/ReparothonMatrix';
import TeardownMatrix from './components/matrices/TeardownMatrix';
import type { TabBadge } from './components/shared/TabSwitcher';
import GenericMatrix from './components/matrices/GenericMatrix';
import InstallFestMatrix from './components/matrices/InstallFestMatrix';
import { INSTALL_FEST_EXPORT_HEADER, installFestExportRows } from './utils/installFest';
import { showToast } from './components/shared/Toast';
import MobileInstallModal from './components/shared/MobileInstallModal';
import UpdateModal from './components/shared/UpdateModal';
import ImpactReportModal from './components/shared/ImpactReportModal';
import ImportPreviewModal from './components/shared/ImportPreviewModal';
import OfflineGuidesLibraryModal from './components/shared/OfflineGuidesLibraryModal';
import { parseImportFile, type ImportCommitResult, type ImportPreviewBundle } from './utils/universalImport';
import ScrollZone from './components/shared/ScrollZone';
import Modal from './components/shared/Modal';
import { readJoinCodeFromUrl, clearJoinCodeFromUrl } from './utils/joinLink';
import ThemeToggle from './components/shared/ThemeToggle';
import VolunteerSurveyButton, { VolunteerSurveyModal } from './components/shared/VolunteerSurveyButton';
import Button from './components/shared/Button';
import MoreMenu from './components/shared/MoreMenu';
import Card from './components/shared/Card';
import Badge from './components/shared/Badge';
import SectionHeader from './components/shared/SectionHeader';
import BrandLogo from './components/shared/BrandLogo';
import { getEventTypeLabel } from './utils/eventLabels';
import { resolveEventStatus } from './utils/eventStatus';
import { HolidayGarlandBar, HolidaySnowLayer } from './components/shared/HolidayDecorations';
import { useHolidayMode } from './utils/holidayTheme';
import { downloadAllContactsXlsx } from './utils/contactExport';
import { saveFile } from './utils/saveFile';
import {
  bloquerPaysage, desepingler, epingler, fileAccept, garderEcranAllume, isAndroidApp, onBoutonRetour, onLienOuvert, pleinEcran,
  quitterApplication
} from './native/android';
import { confirmDialog } from './components/shared/ConfirmDialog';
import {
  WORK_ROLE_LABELS, buildMobileSessionToken, canLockWorkRole, createDefaultPinLock, getDeviceRole,
  getEffectivePinLock, getOrCreateJudgeDeviceId, readEventPinLock, readInitialAdminUnlocked,
  readInitialMobileOnboarded, readLandscapeLock, readLocked, readMobileTechId, readMobileVolunteerName,
  readSavedMode, readSavedWorkRole, resetMobileSessionStorage, saveAdminUnlocked, saveLandscapeLock,
  saveLocked, saveMobileOnboarded, saveMobileOnboardedSession, saveMode, saveWorkRole, storePinCopy,
  tabForMode, type ModeUsage
} from './utils/modeLock';
import { otherActiveAlertsCount, useAllEventsLiveSummaries } from './utils/adminMetrics';
import AdminControlTower from './components/admin/AdminControlTower';
import EventCreationWizard from './components/admin/EventCreationWizard';
import AdminDirectView from './components/admin/AdminDirectView';
import AdminRoleSwitcherView from './components/admin/AdminRoleSwitcherView';
import AdminSettingsHub from './components/admin/AdminSettingsHub';
import { DataExchangeHubModal } from './components/admin/DataExchangeHub';
import AdminPublicControlView from './components/admin/AdminPublicControlView';
import AdminQuickActionsSheet from './components/admin/AdminQuickActionsSheet';
import { ShieldCheck } from 'lucide-react';
import MobileOnboardingWizard from './components/tablette/MobileOnboardingWizard';
import TabletUpdateOverlay from './components/tablette/TabletUpdateOverlay';
import ModeControls from './components/tablette/ModeControls';
import PinDialog from './components/tablette/PinDialog';
import TabletPinSettings from './components/tablette/TabletPinSettings';
import PanneauHote from './components/reseau/PanneauHote';
import PanneauTablette, { TEXTE_NAVIGATEUR } from './components/reseau/PanneauTablette';
import RejoindreEvenement, { rejoindreAvecLien, TEXTE_QR_INCONNU } from './components/tablette/RejoindreEvenement';
import { parseJoinLink } from './utils/joinLink';
import { escapeCsvCell, escapeLatex, sanitizeFileName } from './utils/security';
import { 
  History, Calendar, MapPin, ArrowRight, Trash2, Upload, AlertCircle, Sparkles, Wifi, Share2, AlertTriangle, Download, Smartphone, RefreshCw, HandHeart, CheckCircle2, Monitor, Maximize2
} from 'lucide-react';
import { formatTime } from './components/shared/Stopwatch';
import { getRaffleDraws } from './utils/raffle';
import { CONTACT_EXPORT_HEADER, contactExportCells, protectFormula, readContact } from './utils/contact';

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
  } catch (e) {
    return 'accueil';
  }
}

export default function App() {
  const [activeEvent, setActiveEvent] = useState<EventSettings | null>(null);
  const [pastEvents, setPastEvents] = useState<EventSettings[]>([]);
  const [currentTab, setCurrentTab] = useState<string>(readSavedTab);
  const [tabBadges, setTabBadges] = useState<Record<string, TabBadge>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showDeleteConfirmId, setShowDeleteConfirmId] = useState<string | null>(null);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<any>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(false);
  const [showMobileInstallModal, setShowMobileInstallModal] = useState<boolean>(false);
  const [showGuidesLibraryModal, setShowGuidesLibraryModal] = useState<boolean>(false);
  const [showHomeVolunteerModal, setShowHomeVolunteerModal] = useState<boolean>(false);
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
  const [isLandscapeLocked, setIsLandscapeLocked] = useState<boolean>(() => IS_TABLET && readLandscapeLock());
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
  const [showCreationWizard, setShowCreationWizard] = useState(false);
  const [showDataHubModal, setShowDataHubModal] = useState(false);
  const [showQuickActionsSheet, setShowQuickActionsSheet] = useState(false);
  const [requestedDirectSection, setRequestedDirectSection] = useState<string | null>(null);
  const [impactReportEvent, setImpactReportEvent] = useState<EventSettings | null>(null);
  const [isPublicFullscreenMode, setIsPublicFullscreenMode] = useState(false);
  const [showQuickPublicPreview, setShowQuickPublicPreview] = useState(false);
  useEffect(() => {
    if (currentTab !== 'public') {
      setIsPublicFullscreenMode(false);
    } else {
      setShowQuickPublicPreview(false);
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
        setShowMobileInstallModal(false);
      }
    } else {
      setShowMobileInstallModal(true);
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
    getFileBackupState(eventId).then((state) => { if (!cancelled) setFileBackupState(state); });
    getFileBackupName(eventId).then((name) => { if (!cancelled) setFileBackupName(name); });
    const unsubscribe = registerSyncListener(() => { dirty = true; });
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
      const state = await enableFileBackup(activeEvent.id, `insertech_secours_${activeEvent.name}_${activeEvent.date}.json`.replace(/[\\/:*?"<>|]+/g, '-'));
      setFileBackupState(state);
      setFileBackupName(await getFileBackupName(activeEvent.id));
      if (state === 'on' && (await writeFileBackup(activeEvent.id))) {
        showToast('Fichier de secours enregistré. Il sera mis à jour chaque minute.', 'success');
      }
    } catch (e) {
      // Fenêtre de choix fermée sans fichier : rien à signaler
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
    } catch (e) {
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
      showToast("La fenêtre a été bloquée par le navigateur. Autorisez les fenêtres surgissantes pour cette page.", 'warning');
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
    // La fenêtre d'écran public ne bloque pas sa fermeture (la console garde les données)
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
  const [showNetModal, setShowNetModal] = useState(false);
  // Lien ?rejoindre=CODE ouvert sur une tablette : code proposé dans le formulaire « Rejoindre »
  const [proposedJoinCode, setProposedJoinCode] = useState('');
  const [mismatchedClientVersions, setMismatchedClientVersions] = useState<string[]>(() =>
    networkManager.getMismatchedClientVersions()
  );
  const [isUpdateBlocked, setIsUpdateBlocked] = useState<boolean>(() => networkManager.isUpdateBlocked());

  // États des mises à jour depuis GitHub Releases
  const currentVersion = getAppVersion();
  const [availableRelease, setAvailableRelease] = useState<ReleaseUpdateInfo | null>(null);
  const [isUpdateDismissed, setIsUpdateDismissed] = useState<boolean>(false);
  const [showUpdateModal, setShowUpdateModal] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [kioskUpdaterAvailable, setKioskUpdaterAvailable] = useState<boolean>(false);
  const [isTriggeringX40Update, setIsTriggeringX40Update] = useState<boolean>(false);
  const [importBundle, setImportBundle] = useState<ImportPreviewBundle | null>(null);

  useEffect(() => {
    // S'abonner aux changements de statut réseau et aux versions des tablettes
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

    // Auto-reconnexion réseau au chargement (jamais dans la fenêtre d'écran public :
    // elle suit la console du même ordinateur et réutiliser le code de session entrerait en conflit)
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

    // Lien d'invitation (code QR) : ?rejoindre=CODE connecte directement cet appareil à la session,
    // sauf s'il en est déjà l'hôte (le PC principal qui scannerait son propre code)
    const joinCode = readJoinCodeFromUrl();
    clearJoinCodeFromUrl();
    const isOwnHostCode = savedRole === 'host' && savedCode === joinCode;

    if (joinCode && !isOwnHostCode) {
      // Une tablette rejoint avec le code et la clé ; un navigateur ne peut pas recevoir l'appel du PC
      if (IS_TABLET) {
        setProposedJoinCode(joinCode);
        setShowNetModal(true);
      } else {
        showToast(TEXTE_NAVIGATEUR, 'warning');
      }
    } else if (savedRole && savedCode) {
      // Reprendre la session sur l'activité ouverte (celle du démarrage a pu être quittée depuis)
      const hostEventId = localStorage.getItem('insertech_active_event_id') || savedEventId;
      if (savedRole === 'host' && hostEventId && !IS_TABLET) {
        networkManager.startHost(hostEventId, savedCode, true)
          .then((code) => setSessionCode(code))
          .catch(() => console.warn("Échec de la reprise de la session hôte."));
      } else if (savedRole === 'client' && IS_TABLET) {
        networkManager.joinSession(savedCode, savedEventId || 'temp')
          .then(() => setSessionCode(savedCode))
          .catch(() => console.warn("Échec de la reprise de la session sur la tablette."));
      }
    } else if (networkManager.sessionId) {
      // Si une session est déjà active au montage par un autre moyen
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

  // Mises à jour : vérification seulement à la demande (bouton « Rechercher une mise à jour ») ; l'appli
  // n'appelle jamais internet d'elle-même, même quand le hotspot y a accès

  const handleManualUpdateCheck = async () => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    try {
      const res = await checkForUpdates();
      if (res.status === 'update_available') {
        clearReleaseDismissal();
        setAvailableRelease(res.release);
        setIsUpdateDismissed(false);
        setShowUpdateModal(true);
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
    }
    setShowUpdateModal(false);
  };

  const handleIgnoreUpdate = () => {
    if (availableRelease) {
      ignoreRelease(availableRelease.version);
      setIsUpdateDismissed(true);
    }
    setShowUpdateModal(false);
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
    // Sur tablette non-admin : les mises à jour arrivent du PC hôte (fenêtre Réseau local)
    if (IS_TABLET && !isAdminSession) {
      showToast('Les mises à jour arrivent du PC hôte : sur le PC, fenêtre Réseau local, « Mettre à jour les tablettes ».', 'info');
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
        showToast('Mise à jour X40 lancée. Suivez son état dans Réglages → Poste Kiosque.', 'info');
        setShowUpdateModal(false);
      } finally {
        setIsTriggeringX40Update(false);
      }
      return;
    }
    window.open(availableRelease.htmlUrl, '_blank', 'noopener,noreferrer');
  };

  // Depuis le menu principal, l'activité choisie dans la fenêtre Réseau est ouverte puis partagée
  const handleStartHost = async (eventToHost: EventSettings | null = activeEvent) => {
    if (!eventToHost) return;
    if (eventToHost.id !== activeEvent?.id) handleSelectPastEvent(eventToHost);
    try {
      const code = await networkManager.startHost(eventToHost.id);
      setSessionCode(code);
    } catch (e) {
      showToast("Impossible de démarrer la session hôte.", 'error');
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
      // Un mode verrouillé protège aussi la session : sinon n'importe qui pourrait débrancher le kiosque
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

  const defaultTabFor = (type: EventSettings['type']) =>
    type === 'reparothon' || type === 'install_fest_linux' ? 'accueil' : type === 'kiosque_concours' ? 'pistes' : 'enregistrements';

  const handleLockMode = () => {
    if (!canLockWorkRole(effectiveWorkRole)) {
      showToast("Seul le Kiosque d'inscription peut être verrouillé.", 'warning');
      return;
    }
    saveLocked(true);
    setIsModeLocked(true);
    showToast('Kiosque verrouillé. Maintenez le cadenas 2 secondes pour déverrouiller.', 'info');
  };

  // Tablette verrouillée : plein écran, écran toujours allumé et application épinglée (Retour et Accueil
  // ne sortent plus). Déverrouillée : barres visibles, et l'écran reste allumé seulement pendant une session réseau.
  // Écran public (souvent envoyé au téléviseur par Smart View) : toujours plein écran, allumé et en paysage,
  // verrouillé ou non, puisque personne ne touche la tablette pendant l'événement.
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

  const handleLandscapeChange = (locked: boolean) => {
    saveLandscapeLock(locked);
    setIsLandscapeLocked(locked);
  };

  // Bouton Retour d'Android. Verrouillée : rien. Libre : fermer la fenêtre ouverte, sinon revenir au choix
  // du mode, sinon (accueil ou choix du mode) demander avant de quitter l'application.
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
        // Même effet qu'Échap : la fenêtre décide elle-même de sa fermeture (voir Modal, ConfirmDialog)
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

  // QR du PC lu par l'appareil photo Samsung : insertech://rejoindre ouvre l'appli et rejoint la session
  const sessionCodeRef = useRef('');
  sessionCodeRef.current = sessionCode;
  useEffect(() => {
    if (!IS_TABLET) return;
    let dernier = '';
    return onLienOuvert(async (url) => {
      if (url === dernier) return; // getLaunchUrl rend le même lien à chaque rechargement de la page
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

  // Réglage du code sur le PC : enregistré dans l'activité et envoyé aux tablettes par la synchro
  const handleSaveEventSettings = async (updated: EventSettings) => {
    await networkManager.writeToDatabase('events', 'put', updated);
    setActiveEvent(updated);
    await loadPastEvents();
  };

  // Charger l'état depuis localStorage et Dexie au démarrage
  const loadPastEvents = async () => {
    try {
      const allEvents = await db.events.toArray();
      // Trier par date décroissante
      setPastEvents(allEvents.sort((a, b) => b.createdAt - a.createdAt));
    } catch (e) {
      console.error(e);
    }
  };

  const initApp = async () => {
    setIsLoading(true);
    if (!IS_PUBLIC_WINDOW) {
      // Base du navigateur effacée : la reprendre depuis la sauvegarde SQLite avant tout affichage
      const restored = await restoreFromSqliteIfEmpty();
      if (restored > 0) {
        showToast(`${restored} activité${restored > 1 ? 's' : ''} restaurée${restored > 1 ? 's' : ''} depuis la sauvegarde SQLite.`, 'success');
      }
      startSqliteBackup();
    }
    await loadPastEvents();
    
    // Vérifier s'il y a un événement actif sauvegardé dans localStorage
    const savedEventId = localStorage.getItem('insertech_active_event_id');
    if (savedEventId) {
      try {
        const event = await db.events.get(savedEventId);
        if (event) {
          // L'onglet mémorisé est conservé ; l'effet de validation le corrige s'il ne convient pas à la matrice
          setActiveEvent(event);
        }
      } catch (e) {
        console.error(e);
      }
    }
    setIsLoading(false);
  };

  // Chargement initial, une seule fois : le relancer à chaque changement d'activité affichait l'écran
  // de chargement et démontait toute l'interface, effaçant les formulaires en cours de saisie
  useEffect(() => {
    initApp();
  }, []);

  // Ouvrir ou quitter une activité affiche le haut de la nouvelle vue
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeEvent?.id]);

  useEffect(() => {
    const unsubscribe = registerSyncListener(() => {
      loadPastEvents();
      const savedId = localStorage.getItem('insertech_active_event_id');
      if (savedId) {
        db.events.get(savedId).then(evt => {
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
    const defaultLock = settings.extraData?.verrouillage ? settings.extraData.verrouillage : await createDefaultPinLock();
    const newEvent: EventSettings = {
      ...settings,
      extraData: { ...(settings.extraData || {}), verrouillage: defaultLock },
      id: 'evt-' + Math.random().toString(36).substring(2, 11),
      createdAt: Date.now()
    };

    try {
      // 1. Ajouter à Dexie (et propager sur le réseau si Admin connecté depuis mobile)
      if (networkManager.role === 'client') {
        await networkManager.writeToDatabase('events', 'put', newEvent);
      } else {
        await db.events.add(newEvent);
      }

      // 2. Définir comme actif (aucun participant ou ticket démo n'est ajouté)
      localStorage.setItem('insertech_active_event_id', newEvent.id);
      setActiveEvent(newEvent);

      // 3. Ouvrir directement le tableau de bord Direct en mode Admin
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
    // Tablette : s'inscrire à cet événement auprès du PC hôte (elle ne recevra que ses données)
    if (IS_TABLET && networkManager.role === 'client') networkManager.selectEvent(event.id);
    localStorage.setItem('insertech_active_event_id', event.id);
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

  // QUITTER L'ÉVÉNEMENT (retour au sélecteur)
  const handleLeaveEvent = () => {
    if (IS_TABLET && isModeLocked) return;
    localStorage.removeItem('insertech_active_event_id');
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

      setShowDeleteConfirmId(null);
      await loadPastEvents();
      notifySync();
    } catch (e) {
      console.error(e);
    }
  };

  const [showImpactReportModal, setShowImpactReportModal] = useState(false);

  // EXPORTER LES DONNÉES : ouvre le Centre de Rapport d'Impact (remplace window.prompt)
  const handleExportData = () => {
    if (!activeEvent) return;
    setShowImpactReportModal(true);
  };

  // IMPORTATION UNIFIÉE (Odoo .xlsx/.csv, JSON simple & multi-événements, Excel/CSV, Markdown, LaTeX)
  const handleUnifiedImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const existingEvents = await db.events.toArray();
    const bundle = await parseImportFile(file, existingEvents);
    setImportBundle(bundle);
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
    showToast(`${summaryLabel} (${result.totalAddedRecords} fiche${result.totalAddedRecords > 1 ? 's' : ''} ajoutée${result.totalAddedRecords > 1 ? 's' : ''}).`, 'success');

    if (result.lastEvent && result.createdCount + result.mergedCount === 1) {
      handleSelectPastEvent(result.lastEvent);
    } else if (activeEvent) {
      const refreshed = await db.events.get(activeEvent.id);
      if (refreshed) setActiveEvent(refreshed);
    }
  };

  const renderNetModal = () => {
    return (
      <>
        <Modal
          isOpen={showNetModal}
          onClose={() => setShowNetModal(false)}
          title="Réseau Local sans installation"
          icon={Wifi}
          maxWidth="max-w-md"
        >
        <div className="space-y-4 font-sans text-xs text-app-text-muted">
          <p className="leading-relaxed">
            Connectez plusieurs tablettes d'accueil, PC de chronométrage et écrans de projection en direct en utilisant le hotspot Wi-Fi de votre téléphone portable.
          </p>

          <div className="bg-app-surface-subtle border border-app-card-border p-3.5 rounded-xl space-y-1">
            <div className="text-micro font-semibold text-app-text-muted">Statut réseau actuel</div>
            <div className="font-semibold text-app-text text-sm flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${sessionCode ? 'bg-success animate-pulse' : 'bg-danger'}`} aria-hidden="true"></span>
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

          {/* Administrateur (PC ou cellulaire/APK) : code qui protège la sortie d'un mode verrouillé sur les tablettes */}
          {isAdminSession && activeEvent && (
            <TabletPinSettings event={activeEvent} onSave={handleSaveEventSettings} />
          )}

          {IS_TABLET ? (
            <PanneauTablette
              sessionCode={sessionCode}
              netStatus={netStatus}
              codePropose={proposedJoinCode}
              onJoined={(code) => setSessionCode(code)}
              onLeave={handleLeaveSession}
            />
          ) : sessionCode ? (
            <PanneauHote
              sessionCode={sessionCode}
              evenementNom={activeEvent?.name ?? ''}
              onLeave={handleLeaveSession}
              onOpenMobileInstall={() => {
                setShowNetModal(false);
                setShowMobileInstallModal(true);
              }}
            />
          ) : (
            // Pas de session active : le PC crée la session, les tablettes la rejoignent depuis l'appli Android
            <div className="space-y-5 pt-1">
              {activeEvent ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-app-text">Créer une session</div>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => handleStartHost()}
                    className="w-full"
                  >
                    <Share2 size={15} aria-hidden="true" />
                    <span>Créer la session hôte</span>
                  </Button>
                  <span className="text-xs text-app-text-muted block">Cet appareil devient le PC principal : il trouve et appelle les tablettes du réseau local, sans internet.</span>
                </div>
              ) : (
                // Menu principal : la session partage une activité, il faut donc en choisir une
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-app-text">Partager une activité sur le réseau</div>
                  {pastEvents.length > 0 ? (
                    <>
                      <span className="text-xs text-app-text-muted block">Choisissez l'activité à partager : cet appareil devient le PC principal.</span>
                      {pastEvents.slice(0, 4).map((evt) => (
                        <Button
                          key={evt.id}
                          variant="primary"
                          size="md"
                          onClick={() => handleStartHost(evt)}
                          className="w-full !justify-between"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Share2 size={14} className="shrink-0" aria-hidden="true" />
                            <span className="truncate">Partager « {evt.name} »</span>
                          </span>
                          <span className="text-micro font-medium opacity-85 shrink-0">{getEventTypeLabel(evt.type)}</span>
                        </Button>
                      ))}
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-app-text-muted block">Créez d'abord une activité dans le menu principal, puis revenez ici pour la partager.</span>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => setShowNetModal(false)}
                        className="w-full"
                      >
                        Créer une activité
                      </Button>
                    </>
                  )}
                </div>
              )}
              <p className="text-xs text-app-text-muted leading-relaxed">{TEXTE_NAVIGATEUR}</p>
            </div>
          )}
        </div>
        </Modal>
        <MobileInstallModal
          isOpen={showMobileInstallModal}
          onClose={() => setShowMobileInstallModal(false)}
          deferredPrompt={deferredPwaPrompt}
          onInstallPwa={handleInstallPwa}
          isStandalone={isStandalonePwa}
        />
      </>
    );
  };

  const renderImportValidationModal = () => (
    <ImportPreviewModal
      bundle={importBundle}
      existingEvents={pastEvents}
      onClose={() => setImportBundle(null)}
      onCommitted={handleImportCommitted}
    />
  );

  const allKnownEvents = pastEvents.length > 0 ? pastEvents : activeEvent ? [activeEvent] : [];
  const eventSummaries = useAllEventsLiveSummaries(allKnownEvents);
  const otherAlertsCount = otherActiveAlertsCount(eventSummaries, activeEvent?.id);
  const currentAlertsCount = activeEvent ? (eventSummaries[activeEvent.id]?.alerts.length ?? 0) : 0;

  // Affichage du chargement
  if (isLoading) {
    return (
      <div className="h-dvh bg-app-bg flex flex-col items-center justify-center text-app-text space-y-4">
        <div className="w-10 h-10 rounded-full border-4 border-app-primary-ink border-t-transparent animate-spin" aria-hidden="true"></div>
        <p className="font-sans font-medium text-sm text-app-text-muted">Chargement de l'environnement Insertech…</p>
      </div>
    );
  }

  // Tablette / Mobile (non-admin) : onboarding guidé en 4 étapes (1. Événement si >1, 2. Rôle, 3. Fiche bénévole/réparateur, 4. Vue)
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
            setCurrentTab(role === 'admin' ? 'direct' : role === 'kiosque_formulaire' ? 'formulaire' : defaultTabFor(chosenEvent.type));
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
        {renderNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}
      </>
    );
  }

  // Rendu de la vue active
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
            judgeName={IS_TABLET ? (mobileVolunteerName || 'Animateur Juge') : 'Laptop Admin'}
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
          onOpenNetModal={() => setShowNetModal(true)}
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
          onOpenGuidesLibrary={isAdminSession ? () => setShowGuidesLibraryModal(true) : undefined}
          onOpenMobileInstall={isAdminSession ? () => setShowMobileInstallModal(true) : undefined}
          hideNavigation={IS_TABLET && isModeLocked}
          isAdminSession={isAdminSession}
          activeViewRole={effectiveWorkRole}
          onReturnToAdmin={isAdminSession && effectiveWorkRole !== 'admin' ? handleReturnToAdmin : undefined}
          onQuickActions={() => setShowQuickActionsSheet(true)}
          onCreateNewEvent={() => setShowCreationWizard(true)}
          otherEventsAlertCount={otherAlertsCount}
          currentEventAlertCount={currentAlertsCount}
          allEvents={allKnownEvents}
          eventSummaries={eventSummaries}
          isPublicFullscreenMode={isPublicFullscreenMode}
          onExitPublicFullscreen={() => setIsPublicFullscreenMode(false)}
          onOpenPublicPreview={() => setShowQuickPublicPreview(true)}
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
                <AdminRoleSwitcherView
                  event={activeEvent}
                  onSwitchRole={handleSwitchAdminRole}
                />
              )}
              {currentTab === 'reglages' && (
                <AdminSettingsHub
                  event={activeEvent}
                  allEvents={allKnownEvents}
                  onSaveEvent={handleSaveEventSettings}
                  onDeleteEvent={handleDeleteEvent}
                  onOpenImpactReport={() => {
                    setImpactReportEvent(activeEvent);
                    setShowImpactReportModal(true);
                  }}
                  onTriggerImport={() => jsonImportRef.current?.click()}
                  onCreateEventFromRestarters={handleCreateEvent}
                  onOpenNetModal={() => setShowNetModal(true)}
                  onOpenGuidesLibrary={isAdminSession ? () => setShowGuidesLibraryModal(true) : undefined}
                  onOpenMobileInstall={isAdminSession ? () => setShowMobileInstallModal(true) : undefined}
                  onOpenPublicWindow={handleOpenPublicWindow}
                  netStatus={netStatus}
                  sessionCode={sessionCode}
                  syncColor={syncColor}
                  sqliteStatus={sqliteStatus.status}
                  sqliteSavedAt={sqliteStatus.at}
                  fileBackupState={sqliteStatus.status === 'unavailable' ? fileBackupState : 'unsupported'}
                  onFileBackupClick={handleFileBackupClick}
                  isMobileDevice={IS_TABLET}
                  isUpdateBlocked={isUpdateBlocked || Boolean(sessionCode)}
                />
              )}
              {currentTab === 'public' && (
                isPublicFullscreenMode ? (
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
                )
              )}
            </>
          ) : (
            renderMatrix()
          )}
        </DashboardShell>
        {renderNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}
        {renderImportValidationModal()}
        <AdminQuickActionsSheet
          isOpen={showQuickActionsSheet}
          onClose={() => setShowQuickActionsSheet(false)}
          event={activeEvent}
          onUpdateEvent={handleSaveEventSettings}
          onSwitchRole={(role) => handleSwitchAdminRole(role)}
          onOpenImpactReport={() => {
            setImpactReportEvent(activeEvent);
            setShowImpactReportModal(true);
          }}
          onSelectDirectSection={(sec) => {
            setCurrentTab('direct');
            setRequestedDirectSection(sec);
          }}
        />
        <input
          ref={jsonImportRef}
          id="activeEventImport"
          type="file"
          accept={fileAccept('.xlsx,.xls,.csv,.json,.md,.tex,.latex')}
          onChange={handleUnifiedImport}
          className="hidden"
          aria-label="Importer un fichier Odoo, Excel, CSV ou JSON"
        />
        <EventCreationWizard
          isOpen={showCreationWizard}
          onClose={() => setShowCreationWizard(false)}
          onCreateEvent={handleCreateEvent}
          onImportEvent={handleUnifiedImport}
        />
        <ImpactReportModal
          isOpen={showImpactReportModal}
          onClose={() => {
            setShowImpactReportModal(false);
            setImpactReportEvent(null);
          }}
          event={impactReportEvent || activeEvent}
        />
        <OfflineGuidesLibraryModal
          isOpen={showGuidesLibraryModal}
          onClose={() => setShowGuidesLibraryModal(false)}
        />
        <Modal
          isOpen={showUnifiedAdminBody && showQuickPublicPreview && currentTab !== 'public'}
          onClose={() => setShowQuickPublicPreview(false)}
          title="Aperçu de l'Écran Public"
          icon={Monitor}
          maxWidth="max-w-5xl"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-app-text-muted">
                Aperçu en direct adapté à votre écran.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setShowQuickPublicPreview(false);
                    setIsPublicFullscreenMode(false);
                    setCurrentTab('public');
                  }}
                >
                  <Monitor size={14} aria-hidden="true" />
                  <span>Ouvrir l'onglet Public</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setShowQuickPublicPreview(false);
                    setCurrentTab('public');
                    setIsPublicFullscreenMode(true);
                  }}
                >
                  <Maximize2 size={14} aria-hidden="true" />
                  <span>Plein écran</span>
                </Button>
              </div>
            </div>
            <div className="rounded-2xl border border-app-card-border bg-app-bg p-2 sm:p-3 overflow-hidden">
              {showUnifiedAdminBody && showQuickPublicPreview && currentTab !== 'public' ? renderMatrix('public', true) : null}
            </div>
          </div>
        </Modal>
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
          <p className="text-micro font-semibold text-app-text-muted text-center">
            {label}
          </p>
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
        <ScrollZone as="main" kind="page" className={`relative z-10 flex-1 w-full max-w-xl mx-auto px-3 sm:px-8 pt-6 sm:pt-8 pb-3 sm:pb-8 court:pt-4 court:pb-2 flex flex-col justify-center-safe gap-4 court:gap-2 ${holidayHomeEnabled ? 'holiday-glass-surface' : ''}`}>
          <div className="flex items-center justify-between gap-2.5 sm:gap-3.5 min-w-0">
            <BrandLogo size="md" alt="Insertech" />
            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle isLightTheme={isLightTheme} onToggle={() => setIsLightTheme(!isLightTheme)} />
              <VolunteerSurveyButton iconOnly />
            </div>
          </div>
          <Card as="section" aria-labelledby="join-title" padding="lg" className="space-y-3 court:space-y-2 text-center">
            <h2 id="join-title" className="font-display font-bold text-lg sm:text-xl court:text-base">Rejoindre un événement</h2>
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
                      {qrEventName && (
                        <p className="text-xs font-bold text-app-text leading-snug">{qrEventName}</p>
                      )}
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
        {renderNetModal()}
        {IS_TABLET && <TabletUpdateOverlay />}
      </div>
    );
  }

  // Rendu de la page d'accueil Admin : Tour de contrôle plein écran + Assistant Création 3 étapes
  return (
    <>
      <AdminControlTower
        events={allKnownEvents}
        summaries={eventSummaries}
        onOpenEvent={handleSelectPastEvent}
        onCreateNew={() => setShowCreationWizard(true)}
        onChangeStatus={handleChangeEventStatus}
        onDeleteEvent={handleDeleteEvent}
        onOpenImpactReport={(evt) => {
          setImpactReportEvent(evt);
          setShowImpactReportModal(true);
        }}
        netStatus={netStatus}
        sessionCode={sessionCode}
        syncColor={syncColor}
        onOpenNetModal={() => setShowNetModal(true)}
        isLightTheme={isLightTheme}
        onToggleTheme={() => setIsLightTheme(!isLightTheme)}
        onOpenDataHub={() => setShowDataHubModal(true)}
        onOpenMobileInstall={() => setShowMobileInstallModal(true)}
        onOpenVolunteerSurvey={() => setShowHomeVolunteerModal(true)}
        onCheckUpdates={handleManualUpdateCheck}
        isCheckingUpdate={isCheckingUpdate}
        availableRelease={availableRelease}
        isUpdateDismissed={isUpdateDismissed}
        onOpenUpdateModal={() => setShowUpdateModal(true)}
        mismatchedClientVersions={mismatchedClientVersions}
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

      <DataExchangeHubModal
        isOpen={showDataHubModal}
        onClose={() => setShowDataHubModal(false)}
        activeEvent={null}
        allEvents={allKnownEvents}
        onTriggerFileImport={() => jsonImportRef.current?.click()}
        onCreateEventFromRestarters={handleCreateEvent}
        onOpenImpactReport={(evt) => {
          setImpactReportEvent(evt);
          setShowImpactReportModal(true);
        }}
        sqliteStatus={sqliteStatus.status}
        sqliteSavedAt={sqliteStatus.at}
      />

      <EventCreationWizard
        isOpen={showCreationWizard}
        onClose={() => setShowCreationWizard(false)}
        onCreateEvent={handleCreateEvent}
        onImportEvent={handleUnifiedImport}
      />

      <VolunteerSurveyModal isOpen={showHomeVolunteerModal} onClose={() => setShowHomeVolunteerModal(false)} />

      {impactReportEvent && (
        <ImpactReportModal
          isOpen={showImpactReportModal}
          onClose={() => {
            setShowImpactReportModal(false);
            setImpactReportEvent(null);
          }}
          event={impactReportEvent}
        />
      )}

      {renderNetModal()}
      {renderImportValidationModal()}
      <UpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        release={availableRelease}
        currentVersion={currentVersion}
        isBlocked={isUpdateBlocked || Boolean(sessionCode)}
        onPostpone={handlePostponeUpdate}
        onIgnore={handleIgnoreUpdate}
        onTriggerUpdate={handleTriggerUpdate}
        isX40AutoUpdate={kioskUpdaterAvailable}
        isUpdatingX40={isTriggeringX40Update}
      />
      {IS_TABLET && <TabletUpdateOverlay />}
    </>
  );
}
