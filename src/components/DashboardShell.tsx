import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { EventSettings, PartnerLogo, WorkRole } from '../types';
import { MATRICES_LIST } from './MatrixSelector';
import {
  Download,
  Database,
  Wifi,
  Maximize,
  Minimize,
  Settings2,
  MonitorUp,
  HardDriveDownload,
  AlertTriangle,
  Sun,
  Moon,
  Lock,
  UserCheck,
  HandHeart,
  Library,
  Type,
  Contrast,
  Check,
  ClipboardList,
  Wrench,
  Users,
  Monitor,
  Timer,
  Ticket,
  ClipboardCheck,
  BarChart3,
  Smartphone,
  Activity,
  SlidersHorizontal,
  ShieldCheck,
  Zap
} from 'lucide-react';
import type { FileBackupState } from '../utils/backupFile';
import type { SqliteBackupStatus } from '../utils/sqliteBackup';
import type { SyncIndicatorColor } from '../network';
import type { EventLiveSummary } from '../utils/adminMetrics';
import { WORK_ROLE_LABELS } from '../utils/modeLock';
import { readA11yPrefs, subscribeA11yPrefs, toggleA11yPref, type A11yPrefs } from '../utils/accessibility';
import { motion, AnimatePresence } from 'motion/react';
import ThemeToggle from './shared/ThemeToggle';
import EventMetaBadges from './shared/EventMetaBadges';
import MoreMenu from './shared/MoreMenu';
import { VolunteerSurveyModal } from './shared/VolunteerSurveyButton';
import TabSwitcher, { type TabBadge, type TabItem } from './shared/TabSwitcher';
import { MultiEventHeaderSelector } from './shared/MultiEventControlBar';
import EventIconSwitcher from './admin/EventIconSwitcher';
import BrandLogo from './shared/BrandLogo';
import { HolidayGarlandBar, HolidaySnowLayer } from './shared/HolidayDecorations';
import HolidayGrinchChase from './shared/HolidayGrinchChase';
import { useHolidayMode } from '../utils/holidayTheme';
import { isHolidayChaseEnabled } from '../utils/holidayChase';
import ScrollZone from './shared/ScrollZone';
import Button from './shared/Button';

interface DashboardShellProps {
  event: EventSettings;
  onSelectEvent?: (evt: EventSettings) => void;
  currentTab: string;
  onTabChange: (tab: string) => void;
  // Pastilles d'état fournies par le module actif, par id d'onglet
  tabBadges?: Record<string, TabBadge>;
  onLeaveEvent: () => void;
  onExportData: () => void;
  netStatus: string;
  sessionCode: string;
  onOpenNetModal: () => void;
  onOpenPublicWindow: () => void;
  // Sauvegarde SQLite hors du navigateur (exe PC, APK) ; 'unavailable' ailleurs
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  // Fichier de secours sur le disque (absent quand le navigateur ne le permet pas, ex. tablette)
  fileBackupState?: FileBackupState;
  fileBackupName?: string | null;
  onFileBackupClick?: () => void;
  mismatchedClientVersions?: string[];
  currentVersion?: string;
  isPublicWindow: boolean; // Fenêtre dédiée au projecteur : pas de retour vers la régie
  isNetworkClient?: boolean; // Tablette connectée au PC principal
  isLightTheme: boolean;
  onToggleTheme: () => void;
  workRole?: WorkRole;
  isMobileDevice?: boolean;
  syncColor?: SyncIndicatorColor;
  onOpenRolePicker?: () => void;
  onLockScreen?: () => void;
  onOpenGuidesLibrary?: () => void;
  onOpenMobileInstall?: () => void;
  // Tablette : commandes de mode (verrouiller/déverrouiller Kiosque uniquement) affichées dans l'en-tête
  modeControls?: React.ReactNode;
  // Kiosque verrouillé : pas de retour au menu principal ni de fenêtre réseau
  hideNavigation?: boolean;
  // Nouvelle expérience Admin Mobile-First unifiée
  isAdminSession?: boolean;
  activeViewRole?: WorkRole;
  onReturnToAdmin?: () => void;
  onQuickActions?: () => void;
  onCreateNewEvent?: () => void;
  otherEventsAlertCount?: number;
  currentEventAlertCount?: number;
  allEvents?: EventSettings[];
  eventSummaries?: Record<string, EventLiveSummary>;
  isPublicFullscreenMode?: boolean;
  onExitPublicFullscreen?: () => void;
  onOpenPublicPreview?: () => void;
  children: React.ReactNode;
}

const PROJECTOR_IDLE_MS = 3000;

const SYNC_INDICATOR_STYLES: Record<SyncIndicatorColor, string> = {
  blue: '!bg-info-soft !border-info-border text-info',
  yellow: '!bg-warning-soft !border-warning-border text-warning',
  red: '!bg-danger-soft !border-danger-border text-danger'
};

const SYNC_INDICATOR_LABELS: Record<SyncIndicatorColor, string> = {
  blue: 'Synchronisé',
  yellow: 'Connexion ou envoi en cours',
  red: 'Hors ligne / déconnecté'
};

export default function DashboardShell({
  event,
  onSelectEvent,
  currentTab,
  onTabChange,
  tabBadges = {},
  onLeaveEvent,
  onExportData,
  netStatus,
  sessionCode,
  onOpenNetModal,
  onOpenPublicWindow,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  fileBackupName = null,
  onFileBackupClick,
  mismatchedClientVersions = [],
  currentVersion = __APP_VERSION__,
  isPublicWindow,
  isNetworkClient = false,
  isLightTheme,
  onToggleTheme,
  workRole = 'admin',
  isMobileDevice = false,
  syncColor = 'red',
  onOpenRolePicker,
  onLockScreen,
  onOpenGuidesLibrary,
  onOpenMobileInstall,
  modeControls = null,
  hideNavigation = false,
  isAdminSession = false,
  activeViewRole = workRole,
  onReturnToAdmin,
  onQuickActions,
  onCreateNewEvent,
  otherEventsAlertCount = 0,
  currentEventAlertCount = 0,
  allEvents = [],
  eventSummaries = {},
  isPublicFullscreenMode = false,
  onExitPublicFullscreen,
  onOpenPublicPreview,
  children
}: DashboardShellProps) {
  const matrixInfo = MATRICES_LIST.find((m) => m.type === event.type) || MATRICES_LIST[0];
  const Icon = matrixInfo.icon;
  // Onglets en bas sur cellulaire en portrait (< 640 px), en colonne à gauche sur cellulaire en paysage (< 480 px de haut et >= 560 px de large)
  const NARROW_QUERY = '(max-width: 639px), ((max-height: 480px) and (min-width: 560px))';
  const [isNarrowScreen, setIsNarrowScreen] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(NARROW_QUERY).matches : false
  );
  const isUnifiedAdmin = Boolean(isAdminSession && activeViewRole === 'admin' && !isPublicWindow);
  // En mode Admin, l'onglet Public affiche l'aperçu réduit + barre de pilotage dans tous les formats,
  // et passe en vue projecteur plein écran lorsqu'on clique sur « Plein écran » (isPublicFullscreenMode).
  const isProjectorView =
    isPublicWindow || (currentTab === 'public' && (!isAdminSession || isPublicFullscreenMode));
  const isPublicView = isProjectorView;
  // Mode « Kiosque formulaire » d'une tablette (ou Admin testant Kiosque) : en-tête permanent épuré
  const isKioskFormView = currentTab === 'formulaire';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showVolunteerModal, setShowVolunteerModal] = useState(false);
  const [a11yPrefs, setA11yPrefs] = useState<A11yPrefs>(readA11yPrefs);

  useEffect(() => subscribeA11yPrefs(setA11yPrefs), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const sync = () => setIsNarrowScreen(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Écran public : commandes et curseur masqués après quelques secondes sans pointeur ni clavier
  const [isPointerIdle, setIsPointerIdle] = useState(false);
  useEffect(() => {
    if (!isPublicView) {
      setIsPointerIdle(false);
      return;
    }
    let timer = window.setTimeout(() => setIsPointerIdle(true), PROJECTOR_IDLE_MS);
    const wake = () => {
      setIsPointerIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsPointerIdle(true), PROJECTOR_IDLE_MS);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [isPublicView]);

  // Hauteur réelle de l'en-tête régie, exposée en variable CSS pour les colonnes collantes
  const adminHeaderRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = adminHeaderRef.current;
    const root = document.documentElement;
    if (!header) {
      root.style.removeProperty('--app-header-h');
      return;
    }
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--app-header-h', `${header.offsetHeight}px`);
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--app-header-h');
    };
  }, [isPublicView]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Logos principal et des partenaires enregistrés dans extraData
  const customBrandLogo: PartnerLogo | null = event.extraData?.brandLogo || null;
  const partnerLogos: PartnerLogo[] = event.extraData?.partnerLogos || [];
  const holidayEnabled = useHolidayMode(event);

  // Les onglets de régie du kiosque partagent un seul module : il reste monté (saisie, chronos, tirage)
  const panelKey = event.type === 'kiosque_concours' && !isPublicView && !isUnifiedAdmin ? 'regie' : currentTab;

  // Définir et filtrer les onglets selon la matrice active, le rôle et l'appareil
  let tabs: TabItem[] = [];
  if (isUnifiedAdmin) {
    tabs = [
      {
        id: 'direct',
        label: 'Direct',
        icon: Activity,
        ...(currentEventAlertCount > 0
          ? {
              badge: {
                text: String(currentEventAlertCount),
                srText: `${currentEventAlertCount} alerte${currentEventAlertCount > 1 ? 's' : ''}`,
                tone: 'warning',
                pulse: true
              }
            }
          : {})
      },
      { id: 'roles', label: 'Rôles', icon: UserCheck },
      { id: 'reglages', label: 'Réglages', icon: SlidersHorizontal },
      { id: 'public', label: 'Public', icon: Monitor }
    ];
  } else if (event.type === 'reparothon') {
    if (activeViewRole === 'reparateur' || activeViewRole === 'assistant') {
      tabs = [];
    } else {
      tabs = [
        { id: 'accueil', label: "Console d'accueil", shortLabel: 'Accueil', icon: ClipboardList },
        {
          id: 'techniciens',
          label: activeViewRole === 'accueil' ? "File d'attente & Tables" : 'Gestion Techniciens',
          shortLabel: activeViewRole === 'accueil' ? 'File' : 'Tables',
          icon: Wrench
        },
        ...(!isMobileDevice && !isAdminSession ? [{ id: 'public', label: 'Écran Public', icon: Monitor }] : [])
      ];
    }
  } else if (event.type === 'install_fest_linux') {
    tabs = [
      { id: 'accueil', label: 'Accueil et suivi', shortLabel: 'Suivi', icon: ClipboardList },
      { id: 'techniciens', label: 'Bénévoles', shortLabel: 'Équipe', icon: Users },
      ...(!isMobileDevice && !isAdminSession ? [{ id: 'public', label: 'Écran public', icon: Monitor }] : [])
    ];
  } else if (event.type === 'kiosque_concours') {
    if (activeViewRole === 'juge') {
      tabs = [
        { id: 'pistes', label: 'Mes pistes', shortLabel: 'Pistes', icon: Timer },
        { id: 'participants', label: 'Participants', shortLabel: 'Participants', icon: Users }
      ];
    } else {
      tabs = [
        { id: 'pistes', label: 'Pistes', icon: Timer },
        { id: 'participants', label: 'Participants', icon: Users },
        ...(activeViewRole === 'admin' ? [{ id: 'tirage', label: 'Tirage', icon: Ticket }] : []),
        ...(!isMobileDevice && !isAdminSession ? [{ id: 'public', label: 'Écran public', icon: Monitor }] : [])
      ];
    }
  } else {
    tabs = [
      { id: 'enregistrements', label: 'Présences & Inscriptions', shortLabel: 'Présences', icon: ClipboardCheck },
      { id: 'bilan', label: 'Bilan & Évaluation', shortLabel: 'Bilan', icon: BarChart3 },
      ...(!isMobileDevice && !isAdminSession ? [{ id: 'public', label: 'Écran Public', icon: Monitor }] : [])
    ];
  }

  const tabsWithBadges = tabs.map((tab) => (tabBadges[tab.id] ? { ...tab, badge: tabBadges[tab.id] } : tab));

  const renderMoreMenu = () => (
    <MoreMenu
      iconOnly
      alert={sqliteStatus === 'error' || fileBackupState === 'needs-permission'}
      alertText={sqliteStatus === 'error' ? 'sauvegarde SQLite hors ligne' : 'fichier de secours à réactiver'}
    >
      {(close) => (
        <>
            {!isAdminSession && isMobileDevice && !hideNavigation && onOpenRolePicker && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onOpenRolePicker();
                }}
                title={`Changer de rôle (${WORK_ROLE_LABELS[workRole]})`}
                className="w-full !justify-start"
              >
                <UserCheck size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Changer de rôle ({WORK_ROLE_LABELS[workRole]})</span>
              </Button>
            )}

            {activeViewRole !== 'reparateur' && !isAdminSession && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  setShowVolunteerModal(true);
                }}
                title="Remplir une fiche bénévole"
                className="w-full !justify-start"
              >
                <HandHeart size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Devenir bénévole</span>
              </Button>
            )}

            <Button
              size="sm"
              aria-pressed={a11yPrefs.largeText}
              onClick={() => toggleA11yPref('largeText')}
              className={`w-full !justify-between ${a11yPrefs.largeText ? '!bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink' : ''}`}
            >
              <span className="inline-flex items-center gap-2">
                <Type size={13} aria-hidden="true" />
                <span>Texte agrandi</span>
              </span>
              {a11yPrefs.largeText && <Check size={13} aria-hidden="true" />}
            </Button>

            <Button
              size="sm"
              aria-pressed={a11yPrefs.highContrast}
              onClick={() => toggleA11yPref('highContrast')}
              className={`w-full !justify-between ${a11yPrefs.highContrast ? '!bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink' : ''}`}
            >
              <span className="inline-flex items-center gap-2">
                <Contrast size={13} aria-hidden="true" />
                <span>Contraste élevé</span>
              </span>
              {a11yPrefs.highContrast && <Check size={13} aria-hidden="true" />}
            </Button>

            {isUnifiedAdmin && onQuickActions && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onQuickActions();
                }}
                className="w-full !justify-start"
              >
                <Zap size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Actions rapides</span>
              </Button>
            )}

            {!isUnifiedAdmin && !isMobileDevice && !isNetworkClient && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onOpenPublicWindow();
                }}
                title="Ouvrir l'écran public dans une nouvelle fenêtre, à glisser sur le projecteur ou la télé"
                className="w-full !justify-start"
              >
                <MonitorUp size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Ouvrir le projecteur</span>
              </Button>
            )}

            {onLockScreen && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onLockScreen();
                }}
                title="Verrouiller l'écran administrateur (PIN)"
                className="w-full !justify-start"
              >
                <Lock size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Verrouiller le poste (PIN)</span>
              </Button>
            )}

            <Button size="sm" onClick={onToggleTheme} className="w-full !justify-start">
              {isLightTheme ? <Moon size={13} aria-hidden="true" /> : <Sun size={13} aria-hidden="true" />}
              <span>{isLightTheme ? 'Passer au thème sombre' : 'Passer au thème clair'}</span>
            </Button>

            {!isUnifiedAdmin && activeViewRole === 'admin' && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onExportData();
                }}
                title="Ouvrir le Centre de Rapport d'Impact et Exports"
                className="w-full !justify-start"
              >
                <Download size={13} aria-hidden="true" />
                <span>Rapport d'Impact & Exports</span>
              </Button>
            )}

            {!isUnifiedAdmin && activeViewRole === 'admin' && onOpenGuidesLibrary && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onOpenGuidesLibrary();
                }}
                title="Gérer et pré-télécharger les guides de réparation hors-ligne"
                className="w-full !justify-start"
              >
                <Library size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Bibliothèque de guides hors-ligne</span>
              </Button>
            )}

            {!isUnifiedAdmin && activeViewRole === 'admin' && onOpenMobileInstall && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onOpenMobileInstall();
                }}
                title="Installer l’application sur de nouvelles tablettes (QR Wi-Fi local ou GitHub)"
                className="w-full !justify-start"
              >
                <Smartphone size={13} className="text-app-primary-ink" aria-hidden="true" />
                <span>Installer l’APK sur tablette (QR)</span>
              </Button>
            )}

            {!isUnifiedAdmin && fileBackupState !== 'unsupported' && onFileBackupClick && (
              <Button
                size="sm"
                onClick={() => {
                  close();
                  onFileBackupClick();
                }}
                title={
                  fileBackupState === 'on'
                    ? `Fichier de secours actif${fileBackupName ? ` (${fileBackupName})` : ''}, mis à jour chaque minute. Cliquez pour en choisir un autre.`
                    : fileBackupState === 'needs-permission'
                      ? "Le fichier de secours n'est plus mis à jour depuis le redémarrage : cliquez pour l'autoriser à nouveau"
                      : 'Choisir un fichier sur le disque, mis à jour chaque minute avec les données de cette activité'
                }
                className={`w-full !justify-start ${
                  fileBackupState === 'on'
                    ? '!bg-success-soft !border-success-border text-success'
                    : fileBackupState === 'needs-permission'
                      ? '!bg-warning-soft !border-warning-border text-warning'
                      : ''
                }`}
              >
                <HardDriveDownload size={13} aria-hidden="true" />
                <span>
                  {fileBackupState === 'on' ? 'Secours actif' : fileBackupState === 'needs-permission' ? 'Réactiver le secours' : 'Fichier de secours'}
                </span>
              </Button>
            )}

            <span className="block px-1 text-micro text-app-text-muted">
              Données gardées sur cet appareil (IndexedDB) • v{currentVersion}
            </span>

            {sqliteStatus !== 'unavailable' && (
              <span
                role="status"
                title={
                  sqliteStatus === 'ok'
                    ? `Sauvegarde SQLite à jour${sqliteSavedAt ? ` (${new Date(sqliteSavedAt).toLocaleTimeString('fr-CA')})` : ''} : les données sont aussi gardées hors du navigateur`
                    : sqliteStatus === 'error'
                      ? 'Sauvegarde SQLite injoignable : les données restent dans le navigateur, nouvel essai automatique'
                      : 'Sauvegarde SQLite en cours'
                }
                className={`inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border text-xs font-semibold ${
                  sqliteStatus === 'error'
                    ? 'bg-warning-soft border-warning-border text-warning'
                    : 'bg-success-soft border-success-border text-success'
                }`}
              >
                <Database size={13} aria-hidden="true" />
                <span>
                  {sqliteStatus === 'error'
                    ? 'SQLite hors ligne'
                    : `SQLite à jour${sqliteSavedAt ? ` (${new Date(sqliteSavedAt).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })})` : ''}`}
                </span>
              </span>
            )}
        </>
      )}
    </MoreMenu>
  );

  if (isKioskFormView) {
    return (
      <div className="h-dvh flex flex-col overflow-hidden bg-app-bg text-app-text transition-colors duration-200 relative z-10">
        {holidayEnabled && <HolidaySnowLayer density="subtle" />}
        <header className="relative z-40 shrink-0 bg-app-header border-b border-app-card-border shadow-xs backdrop-blur-xs safe-pt">
          {holidayEnabled && <HolidayGarlandBar variant="compact" />}
          <div className="h-14 min-h-14 court:h-11 court:min-h-11 clavier:h-11 clavier:min-h-11 px-2.5 sm:px-4 flex items-center justify-between gap-2">
          {hideNavigation ? (
            <div className="flex items-center">
              <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech'} src={customBrandLogo?.data} />
            </div>
          ) : (
            <button
              type="button"
              onClick={onLeaveEvent}
              title="Menu principal"
              aria-label="Menu principal"
              className="flex items-center text-left cursor-pointer hover:opacity-90 transition-opacity duration-150 rounded-xl"
            >
              <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech'} src={customBrandLogo?.data} />
            </button>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            {isAdminSession && !hideNavigation && onReturnToAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={onReturnToAdmin}
                title="Revenir au tableau de bord Administrateur"
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Retour Admin</span>
              </Button>
            )}
            {modeControls}
            {!hideNavigation && !isAdminSession && renderMoreMenu()}
          </div>
          </div>
        </header>
        <ScrollZone as="main" kind="page" className={`relative z-10 flex-1 w-full px-3 sm:px-6 pt-6 sm:pt-7 pb-3 sm:pb-6 court:pt-4 court:pb-2 ${holidayEnabled ? 'holiday-glass-surface' : ''}`}>
          {children}
        </ScrollZone>
        <VolunteerSurveyModal
          isOpen={showVolunteerModal}
          onClose={() => setShowVolunteerModal(false)}
          eventId={event.id}
        />
      </div>
    );
  }

  return (
    <div className={`h-dvh flex flex-col overflow-hidden bg-app-bg text-app-text transition-colors duration-200 relative z-10 ${
      isPublicView && isPointerIdle ? 'cursor-none' : ''
    }`}>
      {holidayEnabled && <HolidaySnowLayer density={isPublicView ? 'festive' : 'subtle'} />}
      {isPublicView && holidayEnabled && isHolidayChaseEnabled(event) && (
        <HolidayGrinchChase eventId={event.id} />
      )}
      {/* ==================================================================== */}
      {/* EN-TÊTE ÉCRAN PUBLIC (Kiosque adaptatif clair / sombre, lisible à distance) */}
      {/* ==================================================================== */}
      {isPublicView ? (
        <header className="relative shrink-0 bg-app-header border-b-2 border-primary/60 px-3 sm:px-5 pb-2 pt-[calc(0.5rem+var(--app-safe-top))] flex items-center justify-between gap-4 shadow-sm z-40">
          {holidayEnabled && <HolidayGarlandBar variant="public" />}
          {/* Logo Insertech officiel + Titre & méta sur 1 ligne */}
          <div className="flex items-center gap-3 min-w-0 flex-1 flex-nowrap">
            <BrandLogo size="lg" alt={customBrandLogo?.name || 'Insertech'} src={customBrandLogo?.data} />
            <div className="min-w-0 flex-1 flex items-center gap-3 flex-nowrap">
              <h1
                className="text-app-text font-black tracking-tight font-display leading-none whitespace-nowrap"
                style={{ fontSize: 'clamp(1.1rem, 1.8vw, 1.55rem)', lineHeight: 1.15 }}
                title={event.name}
              >
                {event.name}
              </h1>
              <span className="h-4 w-px bg-app-card-border hidden md:inline-block shrink-0" aria-hidden="true" />
              <EventMetaBadges date={event.date} location={event.location} partner={event.partner} className="hidden md:flex shrink-0" />
            </div>
          </div>

          {/* Zone droite : Dock Partenaires standardisé + Séparateur + Commandes discrètes */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Dock Partenaire Standardisé */}
            {(partnerLogos.length > 0 || event.partner) && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-app-text-muted hidden md:inline shrink-0">
                  Propulsé avec
                </span>
                <div className="flex items-center gap-1.5">
                  {partnerLogos.length > 0 ? (
                    partnerLogos.map((pl) => (
                      <div
                        key={pl.id}
                        title={`Partenaire : ${pl.name}`}
                        className="h-[38px] px-3.5 py-1 rounded-full bg-white border border-app-card-border shadow-xs flex items-center justify-center shrink-0 max-w-[130px] overflow-hidden"
                      >
                        <img
                          src={pl.data}
                          alt={pl.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    ))
                  ) : (
                    <div
                      title={`Partenaire : ${event.partner}`}
                      className="h-[38px] px-3.5 py-1 rounded-full bg-app-card border border-app-card-border shadow-xs flex items-center justify-center shrink-0 max-w-[150px] text-xs font-bold text-app-text"
                    >
                      <span className="truncate">{event.partner}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Commandes de la tablette */}
            {modeControls && (
              <div className={`shrink-0 transition-opacity duration-500 ${isPointerIdle ? 'opacity-0' : ''}`} data-testid="commandes-tablette">
                {modeControls}
              </div>
            )}

            {/* Séparateur vertical discret */}
            <div className={`h-6 w-px bg-app-card-border shrink-0 transition-opacity duration-500 ${isPointerIdle ? 'opacity-0' : ''}`} aria-hidden="true" />

            {/* Groupe des commandes d'administration */}
            <div
              className={`flex items-center gap-1.5 transition-opacity duration-500 shrink-0 focus-within:opacity-100 ${
                isPointerIdle ? 'opacity-0 pointer-events-none' : 'opacity-80 hover:opacity-100'
              }`}
            >
              {!isPublicWindow && !hideNavigation && (
              <Button
                size="sm"
                onClick={() => (onExitPublicFullscreen ? onExitPublicFullscreen() : onTabChange(tabs[0]?.id || 'direct'))}
                title="Basculer vers la console de régie"
                aria-label="Basculer vers la console d'administration"
              >
                <Settings2 size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span className="hidden md:inline">Mode Régie</span>
              </Button>
              )}

              {!isPublicWindow && !isMobileDevice && !isNetworkClient && (
                <Button
                  size="sm"
                  onClick={onOpenPublicWindow}
                  title="Ouvrir l'écran public dans une fenêtre dédiée au projecteur"
                  aria-label="Ouvrir le projecteur"
                >
                  <MonitorUp size={14} className="text-app-primary-ink" aria-hidden="true" />
                  <span className="hidden xl:inline">Projecteur</span>
                </Button>
              )}

              <ThemeToggle isLightTheme={isLightTheme} onToggle={onToggleTheme} />

              <Button
                variant="primary"
                size="icon-sm"
                onClick={toggleFullscreen}
                title={isFullscreen ? "Quitter le plein écran" : "Passer en plein écran télé (Kiosque)"}
                aria-label={isFullscreen ? "Quitter le plein écran" : "Passer en plein écran télé"}
              >
                {isFullscreen ? <Minimize size={14} aria-hidden="true" /> : <Maximize size={14} aria-hidden="true" />}
              </Button>
            </div>
          </div>
        </header>
      ) : (
        /* ==================================================================== */
        /* EN-TÊTE PERMANENT COMPACT SUR UNE LIGNE (Icônes + zéro chevauchement) */
        /* ==================================================================== */
        <header
          ref={adminHeaderRef}
          className="relative z-40 shrink-0 bg-app-header border-b border-app-card-border shadow-xs backdrop-blur-xs transition-colors duration-200 safe-pt"
        >
          {holidayEnabled && <HolidayGarlandBar variant="compact" />}
          <div className="h-14 min-h-14 court:h-11 court:min-h-11 clavier:h-11 clavier:min-h-11 px-2.5 sm:px-4 flex items-center justify-between gap-2">
          {/* Gauche : Logo principal permanent + Icône Événement cliquable (Admin) ou Sélecteur */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
            {isUnifiedAdmin && onSelectEvent ? (
              <>
                {hideNavigation ? (
                  <div className="shrink-0">
                    <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech'} src={customBrandLogo?.data} />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onLeaveEvent}
                    title="Tour de contrôle"
                    aria-label="Menu principal"
                    className="shrink-0 text-left cursor-pointer hover:opacity-90 transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary rounded-xl"
                  >
                    <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech'} src={customBrandLogo?.data} />
                  </button>
                )}
                <EventIconSwitcher
                  activeEvent={event}
                  allEvents={allEvents.length > 0 ? allEvents : [event]}
                  summaries={eventSummaries}
                  otherAlertsCount={otherEventsAlertCount}
                  onSelectEvent={onSelectEvent}
                  onLeaveToControlTower={onLeaveEvent}
                  onCreateNewEvent={onCreateNewEvent}
                />
              </>
            ) : (
              <>
                {hideNavigation ? (
                  <div className="shrink-0">
                    <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech Événements'} src={customBrandLogo?.data} />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onLeaveEvent}
                    title="Menu principal (l'activité reste enregistrée)"
                    aria-label="Menu principal"
                    className="shrink-0 text-left cursor-pointer hover:opacity-90 transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary rounded-xl"
                  >
                    <BrandLogo size="md" alt={customBrandLogo?.name || 'Insertech Événements'} src={customBrandLogo?.data} />
                  </button>
                )}

                {!isKioskFormView && (
                  <>
                    <Icon size={15} className="text-app-primary-ink shrink-0 hidden sm:block" aria-hidden="true" />
                    {!isMobileDevice && !isPublicWindow && !isAdminSession && onSelectEvent ? (
                      <MultiEventHeaderSelector activeEvent={event} onSelectEvent={onSelectEvent} />
                    ) : (
                      <h1
                        className="text-sm sm:text-base font-bold text-app-text truncate font-display max-sm:hidden sm:max-w-[240px] md:max-w-[300px]"
                        title={event.name}
                      >
                        {event.name}
                      </h1>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          {/* Onglets compacts dans l'en-tête sur >= 640px (sur mobile, barre fixe en bas / rail gauche) */}
          {!isNarrowScreen && tabsWithBadges.length > 0 && (
            <TabSwitcher
              tabs={tabsWithBadges}
              currentTab={currentTab}
              onTabChange={onTabChange}
              ariaLabel="Navigation des vues de l'événement"
              compact
            />
          )}

          {/* Droite : strictement minimaliste en Admin (Wi-Fi + Action rapide / Menu), Retour Admin sur rôle terrain */}
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            {isAdminSession && activeViewRole !== 'admin' && !hideNavigation && onReturnToAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={onReturnToAdmin}
                title={`Quitter ${WORK_ROLE_LABELS[activeViewRole]} et revenir en Administrateur`}
                className="min-h-9 px-2.5 sm:px-3"
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Retour Admin</span>
              </Button>
            )}

            {activeViewRole === 'kiosque_formulaire' && modeControls}

            {isUnifiedAdmin && currentTab !== 'public' && onOpenPublicPreview && !hideNavigation && (
              <Button
                size="icon-sm"
                variant="subtle"
                data-testid="btn-admin-quick-public-preview"
                onClick={onOpenPublicPreview}
                aria-label="Aperçu de l'Écran Public"
                title="Aperçu rapide de l'Écran Public"
              >
                <Monitor size={16} className="text-app-primary-ink" aria-hidden="true" />
              </Button>
            )}

            {!hideNavigation && (
              <Button
                size="icon-sm"
                onClick={onOpenNetModal}
                aria-label={`Synchronisation réseau : ${SYNC_INDICATOR_LABELS[syncColor]} (${netStatus})`}
                title={`${SYNC_INDICATOR_LABELS[syncColor]} • ${sessionCode ? sessionCode : netStatus}`}
                className={SYNC_INDICATOR_STYLES[syncColor]}
              >
                <Wifi size={16} aria-hidden="true" />
              </Button>
            )}

            {isUnifiedAdmin ? (
              onQuickActions && currentTab === 'direct' ? (
                <Button
                  variant="primary"
                  size="icon-sm"
                  onClick={onQuickActions}
                  aria-label="Actions rapides"
                  title="Actions rapides (Message flash, appel, tirage, état)"
                >
                  <Zap size={16} aria-hidden="true" />
                </Button>
              ) : (
                renderMoreMenu()
              )
            ) : (
              <>
                {mismatchedClientVersions.map((clientVer) => (
                  <span
                    key={clientVer}
                    role="status"
                    title={`Version différente : tablette en ${clientVer}, PC en ${currentVersion}`}
                    className="hidden sm:inline-flex items-center gap-1 min-h-8 px-2 rounded-lg border bg-warning-soft border-warning-border text-warning text-micro font-semibold shrink-0"
                  >
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>{`Tablette en ${clientVer}, PC en ${currentVersion}`}</span>
                  </span>
                ))}

                {!isAdminSession && renderMoreMenu()}
              </>
            )}
          </div>
          </div>
        </header>
      )}

      {/* Contenu : prend toute la hauteur restante ; la barre d'onglets est en bas (portrait)
          ou en colonne à gauche (cellulaire en paysage). */}
      {(() => {
        const hasInternalScroll =
          isPublicView ||
          isUnifiedAdmin ||
          event.type === 'kiosque_concours' ||
          (event.type === 'reparothon' && (activeViewRole === 'reparateur' || activeViewRole === 'assistant' || activeViewRole === 'accueil')) ||
          (event.type === 'install_fest_linux' && activeViewRole !== 'kiosque_formulaire') ||
          activeViewRole === 'formateur' ||
          activeViewRole === 'accueil';
        const mainSpacing = isPublicView
          ? 'px-2 sm:px-4 pt-7 sm:pt-9 pb-2 sm:pb-4 flex flex-col'
          : event.type === 'kiosque_concours'
            ? 'px-3 sm:px-6 pt-6 sm:pt-7 pb-2.5 sm:pb-3.5 court:pt-4 court:pb-2 flex flex-col'
            : hasInternalScroll
              ? 'px-3 md:px-6 pt-6 md:pt-7 pb-3 md:pb-5 court:pt-3.5 court:pb-2 flex flex-col'
              : 'px-3 md:px-6 pt-6 md:pt-7 pb-3 md:pb-5 court:pt-3.5 court:pb-2';
        const innerContent = (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${event.id}-${panelKey}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              role={isPublicView ? undefined : 'tabpanel'}
              id={isPublicView ? undefined : `panel-${currentTab}`}
              aria-labelledby={isPublicView ? undefined : `tab-${currentTab}`}
              className={`w-full max-w-[1850px] mx-auto ${hasInternalScroll ? 'flex-1 min-h-0 flex flex-col' : 'h-full'}`}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        );
        return (
          <div className="relative z-10 flex-1 min-h-0 flex flex-col court:flex-row">
            {hasInternalScroll ? (
              <main className={`flex-1 min-h-0 overflow-hidden w-full ${mainSpacing} ${holidayEnabled ? 'holiday-glass-surface' : ''} ${isPublicView ? 'public-screen-surface' : ''}`}>
                {innerContent}
              </main>
            ) : (
              <ScrollZone
                as="main"
                kind="page"
                className={`flex-1 w-full ${mainSpacing} ${holidayEnabled ? 'holiday-glass-surface' : ''}`}
              >
                {innerContent}
              </ScrollZone>
            )}

            {/* Barre d'onglets du bas sur cellulaire — un seul tablist monté à la fois */}
            {!isPublicView && isNarrowScreen && tabsWithBadges.length > 0 && (
              <TabSwitcher
                variant="bottom"
                tabs={tabsWithBadges}
                currentTab={currentTab}
                onTabChange={onTabChange}
                ariaLabel="Navigation des vues de l'événement"
                className="court:order-first"
              />
            )}
          </div>
        );
      })()}
      <VolunteerSurveyModal
        isOpen={showVolunteerModal}
        onClose={() => setShowVolunteerModal(false)}
        eventId={event.id}
      />
    </div>
  );
}


