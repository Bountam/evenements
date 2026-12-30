import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  Eye,
  EyeOff,
  Film,
  Gift,
  GraduationCap,
  GripVertical,
  HeartHandshake,
  ImagePlus,
  Info,
  Library,
  MonitorUp,
  PencilLine,
  Plus,
  Recycle,
  RefreshCw,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Upload,
  Users,
  Wifi,
  Wrench
} from 'lucide-react';
import type {
  EventSettings,
  EventStatus,
  PartnerLogo,
  PublicCapsuleContent,
  PublicCapsuleId,
  PublicMediaMeta,
  PublicMediaShowcaseConfig,
  PublicMediaSlotId,
  PublicShowcaseSlideId,
  Technician
} from '../../types';
import {
  deletePublicMediaVideo,
  formatMediaDuration,
  formatMediaFileSize,
  getAllPublicMediaMeta,
  normalizePublicSlideOrder,
  onPublicMediaChange,
  probeLocalVideoFile,
  resolvePublicMediaConfig,
  savePublicMediaVideo,
  type PublicMediaUploadProgress
} from '../../utils/publicMedia';
import { resolvePublicCapsules } from '../../data/insertechImpactFacts';
import { PublicCapsuleEditorForm } from '../shared/PublicCapsuleEditorModal';
import { PrizeEditorForm } from '../shared/PrizeEditorModal';
import { useHolidayMode } from '../../utils/holidayTheme';
import logoInsertechImage from '../../assets/logo-insertech.png';
import { fileToPartnerLogo } from '../../utils/partnerLogos';
import { db, registerSyncListener } from '../../db';
import { networkManager, type SyncIndicatorColor } from '../../network';
import {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  EVENT_STATUS_TONES,
  resolveEventStatus
} from '../../utils/eventStatus';
import { getContestPrizes, serializeContestPrizes } from '../../utils/prizes';
import { DEFAULT_DISTROS, getEventDistros } from '../../utils/installFest';
import type { FileBackupState } from '../../utils/backupFile';
import type { SqliteBackupStatus } from '../../utils/sqliteBackup';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import type { ImportCommitResult, ImportPreviewBundle } from '../../utils/universalImport';
import DataExchangeHub, { type DataHubSubTab } from './DataExchangeHub';
import NetworkDevicesPanel, { type NetworkSubTab } from './NetworkDevicesPanel';
import ResourcesHubPanel from './ResourcesHubPanel';
import SystemSettingsPanel from './SystemSettingsPanel';
import {
  PUBLIC_SLIDE_ORDER,
  resolvePublicDisplayConfig
} from '../matrices/reparothon/PublicEngagementPanel';
import Button from '../shared/Button';
import Card from '../shared/Card';
import Badge from '../shared/Badge';
import ScrollZone from '../shared/ScrollZone';
import { HolidaySnowCap } from '../shared/HolidayDecorations';
import { showToast } from '../shared/Toast';
import { confirmDialog } from '../shared/ConfirmDialog';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

export type SettingsSectionId =
  | 'infos'
  | 'equipe'
  | 'options'
  | 'cloture'
  | 'donnees'
  | 'reseau'
  | 'ressources'
  | 'systeme';

export interface SettingsRouteRequest {
  section: SettingsSectionId;
  dataSubTab?: DataHubSubTab;
  dataScopeId?: string;
  networkSubTab?: NetworkSubTab;
  nonce: number;
}

export interface AdminSettingsHubProps {
  event: EventSettings;
  allEvents: EventSettings[];
  onSaveEvent: (updated: EventSettings) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  requestedRoute?: SettingsRouteRequest | null;
  // Données & Impact inline
  importBundle?: ImportPreviewBundle | null;
  onCancelImport?: () => void;
  onImportCommitted?: (result: ImportCommitResult) => void | Promise<void>;
  onTriggerImport?: () => void;
  onCreateEventFromRestarters?: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  fileBackupState?: FileBackupState;
  onFileBackupClick?: () => void;
  // Réseau & Tablettes inline
  onStartHost: (evt?: EventSettings | null) => void;
  onLeaveSession: () => void;
  onJoinedSession?: (code: string) => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  proposedJoinCode?: string;
  mismatchedClientVersions?: string[];
  deferredPwaPrompt: any;
  onInstallPwa: () => void;
  isStandalonePwa: boolean;
  // Système inline
  isLightTheme: boolean;
  onToggleTheme: () => void;
  currentVersion: string;
  availableRelease: ReleaseUpdateInfo | null;
  isUpdateDismissed?: boolean;
  isCheckingUpdate: boolean;
  onCheckUpdates: () => void;
  isUpdateBlocked?: boolean;
  onPostponeUpdate: () => void;
  onIgnoreUpdate: () => void;
  onTriggerUpdate: () => void;
  isX40AutoUpdate?: boolean;
  isUpdatingX40?: boolean;
  onOpenPublicWindow?: () => void;
  isMobileDevice?: boolean;
}

interface SectionMeta {
  id: SettingsSectionId;
  label: string;
  group: 'event' | 'admin';
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
}

function getSectionsForEvent(eventType: EventSettings['type']): SectionMeta[] {
  const supportsTeam = eventType === 'reparothon' || eventType === 'install_fest_linux';
  const eventGroup: SectionMeta[] = [
    { id: 'infos', label: 'Infos & Logos', group: 'event', icon: Info },
    ...(supportsTeam ? [{ id: 'equipe' as const, label: 'Équipe & Tables', group: 'event' as const, icon: Users }] : []),
    {
      id: 'options',
      label: eventType === 'kiosque_concours' ? 'Écran public' : 'Options',
      group: 'event',
      icon: eventType === 'kiosque_concours' ? MonitorUp : SlidersHorizontal
    },
    { id: 'cloture', label: 'Clôture', group: 'event', icon: Archive }
  ];

  const adminGroup: SectionMeta[] = [
    { id: 'donnees', label: 'Données & Impact', group: 'admin', icon: Database },
    { id: 'reseau', label: 'Réseau & Tablettes', group: 'admin', icon: Wifi },
    { id: 'ressources', label: 'Ressources', group: 'admin', icon: BookOpen },
    { id: 'systeme', label: 'Système', group: 'admin', icon: Settings }
  ];

  return [...eventGroup, ...adminGroup];
}

export default function AdminSettingsHub({
  event,
  allEvents,
  onSaveEvent,
  onDeleteEvent,
  requestedRoute = null,
  importBundle = null,
  onCancelImport,
  onImportCommitted,
  onTriggerImport,
  onCreateEventFromRestarters,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  onFileBackupClick,
  onStartHost,
  onLeaveSession,
  onJoinedSession,
  netStatus,
  sessionCode,
  syncColor,
  proposedJoinCode = '',
  mismatchedClientVersions = [],
  deferredPwaPrompt,
  onInstallPwa,
  isStandalonePwa,
  isLightTheme,
  onToggleTheme,
  currentVersion,
  availableRelease,
  isUpdateDismissed = false,
  isCheckingUpdate,
  onCheckUpdates,
  isUpdateBlocked = false,
  onPostponeUpdate,
  onIgnoreUpdate,
  onTriggerUpdate,
  isX40AutoUpdate = false,
  isUpdatingX40 = false,
  onOpenPublicWindow,
  isMobileDevice = false
}: AdminSettingsHubProps) {
  const [desktopSection, setDesktopSection] = useState<SettingsSectionId>(
    () => requestedRoute?.section ?? 'infos'
  );
  const [mobileSection, setMobileSection] = useState<SettingsSectionId | null>(
    () => requestedRoute?.section ?? null
  );
  const [dataSubTab, setDataSubTab] = useState<DataHubSubTab>(
    () => requestedRoute?.dataSubTab ?? 'import_export'
  );
  const [dataScopeId, setDataScopeId] = useState<string | undefined>(
    () => requestedRoute?.dataScopeId
  );
  const [networkSubTab, setNetworkSubTab] = useState<NetworkSubTab>(
    () => requestedRoute?.networkSubTab ?? 'lan'
  );
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    if (!requestedRoute) return;
    setDesktopSection(requestedRoute.section);
    setMobileSection(requestedRoute.section);
    if (requestedRoute.dataSubTab) setDataSubTab(requestedRoute.dataSubTab);
    if (requestedRoute.dataScopeId !== undefined) setDataScopeId(requestedRoute.dataScopeId);
    if (requestedRoute.networkSubTab) setNetworkSubTab(requestedRoute.networkSubTab);
  }, [requestedRoute?.nonce]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const sections = getSectionsForEvent(event.type);

  // Garantir que la section sélectionnée existe pour le type d'événement actif
  useEffect(() => {
    if (!sections.some((s) => s.id === desktopSection)) {
      setDesktopSection('infos');
    }
    if (mobileSection && !sections.some((s) => s.id === mobileSection)) {
      setMobileSection(null);
    }
  }, [event.type, sections, desktopSection, mobileSection]);

  const holidayEnabled = useHolidayMode(event);
  const hasVisibleUpdate = Boolean(availableRelease && !isUpdateDismissed);

  // Formulaire Infos, État & Logos
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(event.date);
  const [location, setLocation] = useState(event.location);
  const [place, setPlace] = useState(event.place || '');
  const [partner, setPartner] = useState(event.partner || '');
  const [status, setStatus] = useState<EventStatus>(() => resolveEventStatus(event));
  const [brandLogo, setBrandLogo] = useState<PartnerLogo | null>(() => event.extraData?.brandLogo || null);
  const [partnerLogos, setPartnerLogos] = useState<PartnerLogo[]>(() => event.extraData?.partnerLogos || []);
  const [savingInfos, setSavingInfos] = useState(false);

  const brandLogoInputRef = React.useRef<HTMLInputElement | null>(null);
  const addPartnerInputRef = React.useRef<HTMLInputElement | null>(null);
  const replacePartnerInputRef = React.useRef<HTMLInputElement | null>(null);
  const replacingPartnerIdRef = React.useRef<string | null>(null);

  // Équipe & Tables
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [newTechName, setNewTechName] = useState('');
  const [newTechTable, setNewTechTable] = useState('');
  const [newTechSpecs, setNewTechSpecs] = useState<string[]>(['laptop']);

  // Options Concours / Install Fest / Médias Écran Public (éditeurs 100% inline, un seul à la fois)
  const [activeInlineEditor, setActiveInlineEditor] = useState<
    { kind: 'prizes' } | { kind: 'capsule'; capsule: PublicCapsuleContent } | null
  >(null);
  const [draggedSlideId, setDraggedSlideId] = useState<PublicShowcaseSlideId | null>(null);
  const [dragOverSlideId, setDragOverSlideId] = useState<PublicShowcaseSlideId | null>(null);
  const [newDistro, setNewDistro] = useState('');
  const [videoMeta, setVideoMeta] = useState<Record<PublicMediaSlotId, PublicMediaMeta | null>>({
    'video-1': null,
    'video-2': null
  });
  const [videoBusySlot, setVideoBusySlot] = useState<PublicMediaSlotId | null>(null);
  const [videoProgress, setVideoProgress] = useState<PublicMediaUploadProgress | null>(null);
  const video1InputRef = React.useRef<HTMLInputElement | null>(null);
  const video2InputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveInlineEditor(null);
  }, [event.id, desktopSection, mobileSection]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void getAllPublicMediaMeta().then((meta) => {
        if (active) setVideoMeta(meta);
      });
    };
    refresh();
    const unsub = onPublicMediaChange(refresh);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    setName(event.name);
    setDate(event.date);
    setLocation(event.location);
    setPlace(event.place || '');
    setPartner(event.partner || '');
    setStatus(resolveEventStatus(event));
    setBrandLogo(event.extraData?.brandLogo || null);
    setPartnerLogos(event.extraData?.partnerLogos || []);
  }, [event]);

  const loadTechs = async () => {
    try {
      const list = await db.technicians.where('eventId').equals(event.id).toArray();
      setTechnicians(list.sort((a, b) => (a.tableNumber ?? 999) - (b.tableNumber ?? 999)));
    } catch {
      setTechnicians([]);
    }
  };

  useEffect(() => {
    void loadTechs();
    const unsub = registerSyncListener(() => void loadTechs());
    return () => unsub();
  }, [event.id]);

  const navigateToSection = (sectionId: SettingsSectionId) => {
    setDesktopSection(sectionId);
    setMobileSection(sectionId);
  };

  const handleSaveInfos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !location.trim()) {
      showToast('Le nom et la ville sont requis.', 'warning');
      return;
    }
    setSavingInfos(true);
    try {
      await onSaveEvent({
        ...event,
        name: name.trim(),
        date,
        location: location.trim(),
        place: place.trim() || undefined,
        partner: partner.trim() || undefined,
        status,
        extraData: {
          ...(event.extraData || {}),
          brandLogo,
          partnerLogos
        }
      });
      showToast('Informations de l’événement enregistrées.', 'success');
    } finally {
      setSavingInfos(false);
    }
  };

  const saveLogos = async (nextBrand: PartnerLogo | null, nextPartners: PartnerLogo[], message: string) => {
    setBrandLogo(nextBrand);
    setPartnerLogos(nextPartners);
    await onSaveEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        brandLogo: nextBrand,
        partnerLogos: nextPartners
      }
    });
    showToast(message, 'success');
  };

  const handleReplaceBrandLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const converted = await fileToPartnerLogo(file, 'brand-main', 'Logo événement');
      await saveLogos(converted, partnerLogos, 'Logo principal mis à jour.');
    } catch {
      showToast('Impossible de charger ce logo.', 'warning');
    }
  };

  const handleResetBrandLogo = async () => {
    await saveLogos(null, partnerLogos, 'Logo Insertech rétabli.');
  };

  const handleAddPartnerLogos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const added: PartnerLogo[] = [];
    let hadError = false;
    for (let i = 0; i < files.length; i++) {
      try {
        added.push(await fileToPartnerLogo(files[i]));
      } catch {
        hadError = true;
      }
    }
    e.target.value = '';
    if (added.length > 0) {
      await saveLogos(
        brandLogo,
        [...partnerLogos, ...added],
        added.length > 1 ? `${added.length} logos ajoutés.` : 'Logo partenaire ajouté.'
      );
    }
    if (hadError) {
      showToast("Certaines images n'ont pas pu être importées.", 'warning');
    }
  };

  const handleReplacePartnerLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replacingPartnerIdRef.current;
    e.target.value = '';
    replacingPartnerIdRef.current = null;
    if (!file || !targetId) return;
    const existing = partnerLogos.find((l) => l.id === targetId);
    try {
      const updatedLogo = await fileToPartnerLogo(file, targetId, existing?.name);
      const next = partnerLogos.map((l) => (l.id === targetId ? updatedLogo : l));
      await saveLogos(brandLogo, next, 'Logo partenaire modifié.');
    } catch {
      showToast('Impossible de remplacer ce logo.', 'warning');
    }
  };

  const handleRenamePartnerLogo = (logoId: string, nextName: string) => {
    setPartnerLogos((prev) => prev.map((l) => (l.id === logoId ? { ...l, name: nextName } : l)));
  };

  const handleCommitPartnerLogoName = async () => {
    await onSaveEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        brandLogo,
        partnerLogos
      }
    });
  };

  const handleRemovePartnerLogo = async (logoId: string) => {
    const next = partnerLogos.filter((l) => l.id !== logoId);
    await saveLogos(brandLogo, next, 'Logo partenaire retiré.');
  };

  const handleQuickStatus = async (next: EventStatus) => {
    setStatus(next);
    await onSaveEvent({ ...event, status: next });
    showToast(`État mis à jour : ${EVENT_STATUS_LABELS[next]}.`, 'success');
  };

  const handleAddTech = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTechName.trim();
    if (!trimmed) {
      showToast('Indiquez le nom du bénévole ou technicien.', 'warning');
      return;
    }
    const tech: Technician = {
      id: 'tech-' + Math.random().toString(36).substring(2, 11),
      eventId: event.id,
      name: trimmed,
      specialties: newTechSpecs.length > 0 ? newTechSpecs : ['laptop'],
      softwareSpecialties: ['windows', 'linux'],
      tableNumber: newTechTable ? Number(newTechTable) : null,
      status: 'libre',
      currentTicketId: null,
      createdAt: Date.now()
    };
    await networkManager.writeToDatabase('technicians', 'put', tech);
    setNewTechName('');
    setNewTechTable('');
    showToast(`${trimmed} ajouté à l'équipe.`, 'success');
    await loadTechs();
  };

  const handleRemoveTech = async (tech: Technician) => {
    const ok = await confirmDialog({
      title: `Retirer ${tech.name} ?`,
      message: 'Ce technicien ne figurera plus sur la carte des tables.',
      confirmLabel: 'Retirer',
      tone: 'destructive'
    });
    if (!ok) return;
    await networkManager.writeToDatabase('technicians', 'delete', tech.id);
    await loadTechs();
  };

  const distros = getEventDistros(event);
  const handleAddDistro = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDistro.trim();
    if (!trimmed || distros.includes(trimmed)) return;
    await onSaveEvent({
      ...event,
      extraData: { ...(event.extraData || {}), installDistros: [...distros, trimmed] }
    });
    setNewDistro('');
  };

  const handleRemoveDistro = async (d: string) => {
    const next = distros.filter((x) => x !== d);
    await onSaveEvent({
      ...event,
      extraData: { ...(event.extraData || {}), installDistros: next.length > 0 ? next : DEFAULT_DISTROS }
    });
  };

  const handleDeleteCurrentEvent = async () => {
    const ok = await confirmDialog({
      title: `Supprimer « ${event.name} » ?`,
      message: 'Cette suppression efface définitivement toutes les fiches de cette activité sur cet appareil.',
      confirmLabel: 'Supprimer',
      tone: 'destructive'
    });
    if (ok) await onDeleteEvent(event.id);
  };

  const renderSectionBadge = (sectionId: SettingsSectionId, active: boolean) => {
    const activeChip = 'bg-secondary/15 text-secondary border border-secondary/20';

    if (sectionId === 'infos') {
      return active ? (
        <span className={`px-1.5 py-0.5 rounded-md text-micro font-semibold shrink-0 ${activeChip}`}>
          {EVENT_STATUS_LABELS[status]}
        </span>
      ) : (
        <Badge tone={EVENT_STATUS_TONES[status]} className="shrink-0">
          {EVENT_STATUS_LABELS[status]}
        </Badge>
      );
    }

    if (sectionId === 'equipe' && technicians.length > 0) {
      return (
        <span
          className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums shrink-0 ${
            active ? activeChip : 'bg-app-surface-subtle text-app-text-muted'
          }`}
        >
          {technicians.length}
        </span>
      );
    }

    if (sectionId === 'donnees') {
      if (importBundle) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink'
            }`}
          >
            Import
          </span>
        );
      }
      if (sqliteStatus === 'error') {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-warning-soft border border-warning-border text-warning'
            }`}
          >
            SQLite
          </span>
        );
      }
      return null;
    }

    if (sectionId === 'reseau') {
      if (mismatchedClientVersions.length > 0) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold shrink-0 ${
              active ? activeChip : 'bg-warning-soft border border-warning-border text-warning'
            }`}
          >
            Maj
          </span>
        );
      }
      return (
        <span
          className={`px-1.5 py-0.5 rounded-md text-micro font-semibold shrink-0 tabular-nums ${
            active
              ? activeChip
              : sessionCode
                ? 'bg-success-soft border border-success-border text-success'
                : 'bg-app-surface-subtle text-app-text-muted'
          }`}
        >
          {sessionCode ? `Session ${sessionCode}` : 'Local'}
        </span>
      );
    }

    if (sectionId === 'systeme') {
      if (hasVisibleUpdate && availableRelease) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums shrink-0 ${
              active ? activeChip : 'bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink'
            }`}
          >
            v{availableRelease.version}
          </span>
        );
      }
      if (holidayEnabled) {
        return (
          <span
            className={`px-1.5 py-0.5 rounded-md text-micro font-semibold shrink-0 ${
              active ? activeChip : 'bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink'
            }`}
          >
            Fêtes
          </span>
        );
      }
    }

    return null;
  };

  const renderSectionContent = (sectionId: SettingsSectionId) => {
    if (sectionId === 'infos') {
      return (
        <form onSubmit={handleSaveInfos} className="@container space-y-4">
          <Card padding="md" className="space-y-4">
            <div className="space-y-1.5">
              <span className={fieldLabelClass}>État de l'événement</span>
              <div className="grid grid-cols-2 @md:grid-cols-4 gap-2">
                {EVENT_STATUSES.map((st) => {
                  const active = status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void handleQuickStatus(st)}
                      className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-primary text-secondary border-primary font-bold'
                          : 'bg-app-surface-subtle text-app-text border-app-card-border hover:border-app-primary-soft-border'
                      }`}
                    >
                      {active && <Check size={14} aria-hidden="true" />}
                      <span>{EVENT_STATUS_LABELS[st]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 @md:grid-cols-3 gap-3">
              <div className="space-y-1 @md:col-span-2">
                <label htmlFor="settings-event-name" className={fieldLabelClass}>
                  Nom de l'activité
                </label>
                <input
                  id="settings-event-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={fieldInputClass}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="settings-event-date" className={fieldLabelClass}>
                  Date
                </label>
                <input
                  id="settings-event-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={fieldInputClass}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="settings-event-location" className={fieldLabelClass}>
                  Ville / Municipalité
                </label>
                <input
                  id="settings-event-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={fieldInputClass}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="settings-event-place" className={fieldLabelClass}>
                  Lieu précis
                </label>
                <input
                  id="settings-event-place"
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Ex. Local A-100"
                  className={fieldInputClass}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="settings-event-partner" className={fieldLabelClass}>
                  Partenaire
                </label>
                <input
                  id="settings-event-partner"
                  type="text"
                  value={partner}
                  onChange={(e) => setPartner(e.target.value)}
                  placeholder="Optionnel"
                  className={fieldInputClass}
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" size="md" disabled={savingInfos}>
                <Check size={15} aria-hidden="true" />
                <span>{savingInfos ? 'Enregistrement…' : 'Enregistrer les modifications'}</span>
              </Button>
            </div>
          </Card>

          <Card padding="md" className="space-y-4">
            <h3
              className="font-display font-bold text-base text-app-text text-balance"
              title="Logo principal affiché en en-tête et logos partenaires affichés sur l'Écran Public"
            >
              Logos de l'événement et des partenaires
            </h3>

            {/* Logo principal */}
            <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-14 w-32 rounded-lg bg-white border border-app-card-border p-2 flex items-center justify-center shrink-0">
                  <img
                    src={brandLogo?.data || logoInsertechImage}
                    alt={brandLogo?.name || 'Insertech'}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-app-text block">Logo principal</span>
                  <span className="text-xs text-app-text-muted block">
                    {brandLogo ? 'Personnalisé' : 'Insertech par défaut'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={brandLogoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReplaceBrandLogo}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => brandLogoInputRef.current?.click()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Modifier le logo</span>
                </Button>
                {brandLogo && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleResetBrandLogo()}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Rétablir Insertech</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Logos partenaires */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={fieldLabelClass}
                  title="Affichés sur l'Écran Public et dans l'en-tête avec « Propulsé avec »"
                >
                  Logos des partenaires ({partnerLogos.length})
                </span>
                <div>
                  <input
                    ref={addPartnerInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleAddPartnerLogos}
                    className="hidden"
                  />
                  <input
                    ref={replacePartnerInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleReplacePartnerLogo}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => addPartnerInputRef.current?.click()}
                  >
                    <ImagePlus size={14} aria-hidden="true" />
                    <span>Ajouter un logo</span>
                  </Button>
                </div>
              </div>

              {partnerLogos.length > 0 ? (
                <div className="grid grid-cols-1 @sm:grid-cols-2 @lg:grid-cols-3 gap-3">
                  {partnerLogos.map((logo) => (
                    <div
                      key={logo.id}
                      className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex flex-col gap-2"
                    >
                      <div className="h-20 rounded-lg bg-white border border-app-card-border p-2 flex items-center justify-center">
                        <img
                          src={logo.data}
                          alt={logo.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <input
                        type="text"
                        value={logo.name}
                        aria-label={`Nom du partenaire ${logo.name}`}
                        onChange={(e) => handleRenamePartnerLogo(logo.id, e.target.value)}
                        onBlur={() => void handleCommitPartnerLogoName()}
                        placeholder="Nom du partenaire"
                        className="w-full min-h-9 px-2.5 py-1 rounded-lg bg-app-input border border-app-input-border text-xs font-medium text-app-text"
                      />
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="subtle"
                          className="flex-1"
                          onClick={() => {
                            replacingPartnerIdRef.current = logo.id;
                            replacePartnerInputRef.current?.click();
                          }}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          <span>Modifier</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Supprimer le logo ${logo.name}`}
                          onClick={() => void handleRemovePartnerLogo(logo.id)}
                          className="text-danger hover:bg-danger-soft"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-dashed border-app-card-border text-xs text-app-text-muted text-center">
                  Aucun logo partenaire.
                </div>
              )}
            </div>
          </Card>
        </form>
      );
    }

    if (sectionId === 'equipe') {
      return (
        <div className="space-y-4">
          <Card padding="md" className="@container space-y-3">
            <h3 className="font-display font-bold text-base text-app-text">Ajouter un membre ou une table</h3>
            <form onSubmit={handleAddTech} className="grid grid-cols-1 @md:grid-cols-3 gap-2.5">
              <input
                type="text"
                placeholder="Nom du technicien / bénévole"
                value={newTechName}
                onChange={(e) => setNewTechName(e.target.value)}
                className={`${fieldInputClass} @md:col-span-2`}
              />
              <input
                type="number"
                min={1}
                max={30}
                placeholder="N° table (optionnel)"
                value={newTechTable}
                onChange={(e) => setNewTechTable(e.target.value)}
                className={fieldInputClass}
              />
              <div className="@md:col-span-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['laptop', 'pc_tour', 'cellulaire', 'tablette'] as const).map((sp) => {
                    const active = newTechSpecs.includes(sp);
                    return (
                      <button
                        key={sp}
                        type="button"
                        onClick={() =>
                          setNewTechSpecs(active ? newTechSpecs.filter((x) => x !== sp) : [...newTechSpecs, sp])
                        }
                        className={`min-h-8 px-2.5 py-1 rounded-lg border text-micro font-semibold cursor-pointer ${
                          active
                            ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                            : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                        }`}
                      >
                        {sp.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
                <Button type="submit" variant="primary" size="md">
                  <Plus size={15} aria-hidden="true" />
                  <span>Ajouter</span>
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-2">
            {technicians.map((tech) => (
              <Card key={tech.id} padding="sm" className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-display font-bold text-sm text-app-text block break-words">
                    {tech.tableNumber ? `Table ${tech.tableNumber} • ` : ''}
                    {tech.name}
                  </span>
                  <span className="text-micro text-app-text-muted block break-words">
                    {tech.specialties.join(', ') || 'Polyvalent'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge tone={tech.status === 'libre' ? 'success' : 'neutral'}>{tech.status}</Badge>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => void handleRemoveTech(tech)}
                    aria-label={`Retirer ${tech.name}`}
                    className="text-danger hover:bg-danger-soft"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      );
    }

    if (sectionId === 'options') {
      if (event.type === 'kiosque_concours') {
        const prizes = getContestPrizes(event);
        const mediaConfig = resolvePublicMediaConfig(event);
        const resolvedCapsules = resolvePublicCapsules(mediaConfig);
        const capsuleById = Object.fromEntries(
          resolvedCapsules.map((c) => [c.id, c])
        ) as Record<PublicCapsuleId, PublicCapsuleContent>;
        const orderedSlides = normalizePublicSlideOrder(mediaConfig.slideOrder);
        const showPrizes = mediaConfig.showPrizes !== false;

        const updateMediaConfig = async (patch: Partial<PublicMediaShowcaseConfig>) => {
          await onSaveEvent({
            ...event,
            extraData: {
              ...(event.extraData || {}),
              publicMediaConfig: { ...mediaConfig, ...patch }
            }
          });
        };

        const handleVideoFileSelected = async (
          slotId: PublicMediaSlotId,
          e: React.ChangeEvent<HTMLInputElement>
        ) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setVideoBusySlot(slotId);
          setVideoProgress({ phase: 'uploading', percent: 0, label: 'Préparation de la vidéo…' });
          try {
            const saved = await savePublicMediaVideo(slotId, file, (progress) => {
              setVideoProgress(progress);
            });
            if (saved.optimized) {
              const sizeSummary =
                typeof saved.originalSize === 'number' && saved.originalSize > 0
                  ? `${formatMediaFileSize(saved.originalSize)} → ${formatMediaFileSize(saved.size)}`
                  : formatMediaFileSize(saved.size);
              const durLabel = formatMediaDuration(saved.durationSec ?? null);
              showToast(
                durLabel
                  ? `Vidéo optimisée en HD H.264 (${sizeSummary} • ${durLabel}).`
                  : `Vidéo optimisée en HD H.264 (${sizeSummary}).`,
                'success'
              );
            } else {
              const probe = await probeLocalVideoFile(file);
              if (probe.warning) {
                showToast(probe.warning, 'warning');
              } else {
                const details = [formatMediaFileSize(saved.size)];
                if (probe.width >= 3800 || probe.height >= 2100) {
                  details.push('4K');
                } else if (probe.width >= 1900 && probe.height >= 1000) {
                  details.push('HD');
                }
                const durLabel = formatMediaDuration(probe.durationSec);
                if (durLabel) details.push(durLabel);
                showToast(`Vidéo enregistrée localement (${details.join(' • ')}).`, 'success');
              }
            }
          } catch (err: any) {
            showToast(err?.message || 'Impossible de charger cette vidéo.', 'error');
          } finally {
            setVideoBusySlot(null);
            setVideoProgress(null);
          }
        };

        const handleRemoveVideo = async (slotId: PublicMediaSlotId) => {
          setVideoBusySlot(slotId);
          try {
            await deletePublicMediaVideo(slotId);
            showToast(
              `${slotId === 'video-1' ? 'Vidéo 1' : 'Vidéo 2'} retirée de la rotation.`,
              'info'
            );
          } finally {
            setVideoBusySlot(null);
          }
        };

        const handleSaveCapsule = async (updated: PublicCapsuleContent) => {
          const nextCapsules = {
            ...(mediaConfig.capsules || {}),
            [updated.id]: {
              badge: updated.badge,
              highlight: updated.highlight,
              title: updated.title,
              body: updated.body,
              metrics: updated.metrics,
              footer: updated.footer,
              enabled: updated.enabled
            }
          };
          await updateMediaConfig({ capsules: nextCapsules });
          showToast(`${updated.adminLabel} mise à jour.`, 'success');
        };

        const handleToggleCapsule = async (capsule: PublicCapsuleContent) => {
          const nextEnabled = !capsule.enabled;
          const nextCapsules = {
            ...(mediaConfig.capsules || {}),
            [capsule.id]: {
              ...(mediaConfig.capsules?.[capsule.id] || {}),
              enabled: nextEnabled
            }
          };
          await updateMediaConfig({ capsules: nextCapsules });
          showToast(`${capsule.adminLabel} ${nextEnabled ? 'activée' : 'masquée'}.`, 'info');
        };

        const handleReorderSlide = async (fromId: PublicShowcaseSlideId, toId: PublicShowcaseSlideId) => {
          const fromIdx = orderedSlides.indexOf(fromId);
          const toIdx = orderedSlides.indexOf(toId);
          if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
          const nextOrder = [...orderedSlides];
          const [moved] = nextOrder.splice(fromIdx, 1);
          nextOrder.splice(toIdx, 0, moved);
          await updateMediaConfig({ slideOrder: nextOrder });
          showToast('Ordre des diapositives mis à jour.', 'success');
        };

        const handleMoveSlideByStep = async (slideId: PublicShowcaseSlideId, delta: -1 | 1) => {
          const idx = orderedSlides.indexOf(slideId);
          const targetIdx = idx + delta;
          if (idx === -1 || targetIdx < 0 || targetIdx >= orderedSlides.length) return;
          await handleReorderSlide(slideId, orderedSlides[targetIdx]);
        };

        const getSlideIcon = (slideId: PublicShowcaseSlideId) => {
          switch (slideId) {
            case 'prizes':
              return Gift;
            case 'video-1':
            case 'video-2':
              return Film;
            case 'capsule_economie_sociale':
              return HeartHandshake;
            case 'capsule_economie_circulaire':
              return Recycle;
            case 'capsule_insertion':
              return GraduationCap;
            case 'capsule_techno_engage':
              return Wrench;
          }
        };

        // Éditeur inline (Prix ou Capsule) — un seul ouvert à la fois, zéro modale
        if (activeInlineEditor) {
          return (
            <Card padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-app-card-border">
                <Button
                  type="button"
                  size="sm"
                  variant="subtle"
                  onClick={() => setActiveInlineEditor(null)}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Retour</span>
                </Button>
                <h3 className="font-display font-bold text-base text-app-text text-balance">
                  {activeInlineEditor.kind === 'prizes'
                    ? 'Prix du concours'
                    : activeInlineEditor.capsule.adminLabel}
                </h3>
              </div>

              {activeInlineEditor.kind === 'prizes' ? (
                <PrizeEditorForm
                  prizes={prizes}
                  onCancel={() => setActiveInlineEditor(null)}
                  onSave={async (next) => {
                    const currentEvent = (await db.events.get(event.id)) || event;
                    const cleanExtra = { ...(currentEvent.extraData || {}) } as Record<string, any>;
                    delete cleanExtra.best;
                    delete cleanExtra.raffle;
                    await onSaveEvent({
                      ...currentEvent,
                      extraData: { ...cleanExtra, contestPrizes: serializeContestPrizes(next) }
                    });
                    setActiveInlineEditor(null);
                    showToast('Prix mis à jour.', 'success');
                  }}
                />
              ) : (
                <PublicCapsuleEditorForm
                  capsule={activeInlineEditor.capsule}
                  onCancel={() => setActiveInlineEditor(null)}
                  onSave={async (updated) => {
                    await handleSaveCapsule(updated);
                    setActiveInlineEditor(null);
                  }}
                />
              )}
            </Card>
          );
        }

        return (
          <Card padding="md" className="space-y-4">
            <h3
              className="font-display font-bold text-base text-app-text flex items-center gap-2"
              title="Glissez les lignes pour réordonner l'affichage. Chaque vidéo joue plein cadre sans texte jusqu'à la fin."
            >
              <MonitorUp size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>Configuration de l'écran public</span>
            </h3>

            {/* Liste légère des 7 diapositives avec glisser-déposer */}
            <div role="list" aria-label="Ordre des diapositives de l'écran public" className="space-y-3.5 pt-1">
              {orderedSlides.map((slideId, index) => {
                const SlideIcon = getSlideIcon(slideId);
                const isVideo = slideId === 'video-1' || slideId === 'video-2';
                const isPrizes = slideId === 'prizes';
                const videoMetaItem = isVideo ? videoMeta[slideId] : null;
                const videoInputRef = slideId === 'video-1' ? video1InputRef : video2InputRef;
                const isBusyVideo = isVideo && videoBusySlot === slideId;
                const capsule = !isPrizes && !isVideo ? capsuleById[slideId] : null;

                const rowTitle = isPrizes
                  ? 'Prix du concours'
                  : isVideo
                  ? slideId === 'video-1'
                    ? 'Vidéo 1'
                    : 'Vidéo 2'
                  : capsule?.adminLabel || '';

                const rowSummary = isPrizes
                  ? `${prizes.best.shortTitle || prizes.best.title} • ${prizes.raffle.shortTitle || prizes.raffle.title}`
                  : isVideo
                  ? videoMetaItem
                    ? `${videoMetaItem.fileName} (${formatMediaFileSize(videoMetaItem.size)})`
                    : 'MP4 4K ou WebM jusqu’à 3 Go, plein cadre sans texte'
                  : `${capsule?.highlight || ''} — ${capsule?.title || ''}`;

                const isVisible = isPrizes
                  ? showPrizes
                  : isVideo
                  ? Boolean(videoMetaItem)
                  : Boolean(capsule?.enabled);

                const statusLabel = isVideo
                  ? videoMetaItem
                    ? 'Prête'
                    : 'Vide'
                  : isVisible
                  ? 'Affichée'
                  : 'Masquée';

                const isDragging = draggedSlideId === slideId;
                const isDragOver = dragOverSlideId === slideId && draggedSlideId !== slideId;

                return (
                  <div
                    key={slideId}
                    role="listitem"
                    title={rowSummary}
                    data-testid={`public-slide-row-${slideId}`}
                    draggable={true}
                    onDragStart={(e) => {
                      setDraggedSlideId(slideId);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', slideId);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverSlideId !== slideId) {
                        setDragOverSlideId(slideId);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverSlideId === slideId) {
                        setDragOverSlideId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId =
                        draggedSlideId || (e.dataTransfer.getData('text/plain') as PublicShowcaseSlideId);
                      setDraggedSlideId(null);
                      setDragOverSlideId(null);
                      if (sourceId && sourceId !== slideId) {
                        void handleReorderSlide(sourceId, slideId);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggedSlideId(null);
                      setDragOverSlideId(null);
                    }}
                    className={`relative rounded-xl border px-2.5 pt-3.5 pb-2 sm:px-3 flex flex-col gap-2 cursor-grab active:cursor-grabbing transition-colors ${
                      isDragOver
                        ? 'border-primary bg-app-primary-soft/60 ring-2 ring-primary/30'
                        : isDragging
                        ? 'opacity-55 border-dashed border-app-primary-ink bg-app-surface-subtle'
                        : 'border-app-card-border bg-app-surface-subtle'
                    }`}
                  >
                    <div className="absolute -top-2.5 right-2.5 z-10 flex rounded-lg bg-app-card overflow-hidden shadow-xs">
                      <Badge tone={isVisible ? 'success' : 'neutral'} className="flex items-center text-micro px-2 py-0.5 leading-none">
                        <span>{statusLabel}</span>
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                        <GripVertical size={15} className="text-app-text-muted shrink-0" aria-hidden="true" />
                        <span className="w-6 h-6 rounded-lg bg-app-card border border-app-card-border font-mono font-bold text-xs text-app-text flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <span className="hidden sm:inline-flex p-1.5 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink shrink-0">
                          <SlideIcon size={14} aria-hidden="true" />
                        </span>
                        <span className="font-display font-bold text-xs sm:text-sm text-app-text leading-tight text-balance">
                          {rowTitle}
                        </span>
                      </div>

                      <div
                        data-testid={isVideo ? `public-video-slot-${slideId}` : undefined}
                        className="flex items-center gap-0.5 sm:gap-1 shrink-0"
                      >
                        {isVideo && (
                          <>
                            <input
                              ref={videoInputRef}
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov"
                              className="hidden"
                              onChange={(e) => void handleVideoFileSelected(slideId, e)}
                            />
                            <Button
                              variant="secondary"
                              size="icon-sm"
                              disabled={isBusyVideo}
                              aria-label={videoMetaItem ? `Remplacer ${rowTitle}` : `Choisir ${rowTitle}`}
                              title={videoMetaItem ? `Remplacer ${rowTitle}` : `Choisir ${rowTitle}`}
                              className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                              onClick={() => videoInputRef.current?.click()}
                            >
                              <Upload size={14} aria-hidden="true" />
                            </Button>
                            {videoMetaItem && (
                              <Button
                                variant="subtle"
                                size="icon-sm"
                                disabled={isBusyVideo}
                                aria-label={`Retirer ${rowTitle}`}
                                title={`Retirer ${rowTitle}`}
                                className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                                onClick={() => void handleRemoveVideo(slideId)}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </Button>
                            )}
                          </>
                        )}

                        {isPrizes && (
                          <>
                            <Button
                              variant="secondary"
                              size="icon-sm"
                              aria-label={`Modifier ${rowTitle}`}
                              title={`Modifier ${rowTitle}`}
                              className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                              onClick={() => setActiveInlineEditor({ kind: 'prizes' })}
                            >
                              <PencilLine size={14} aria-hidden="true" />
                            </Button>
                            <Button
                              variant="subtle"
                              size="icon-sm"
                              aria-label={showPrizes ? 'Masquer Prix du concours' : 'Afficher Prix du concours'}
                              aria-pressed={showPrizes}
                              title={showPrizes ? 'Masquer' : 'Afficher'}
                              className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                              onClick={() => void updateMediaConfig({ showPrizes: !showPrizes })}
                            >
                              {showPrizes ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
                            </Button>
                          </>
                        )}

                        {capsule && (
                          <>
                            <Button
                              variant="secondary"
                              size="icon-sm"
                              aria-label={`Modifier ${capsule.adminLabel}`}
                              title={`Modifier ${capsule.adminLabel}`}
                              className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                              onClick={() => setActiveInlineEditor({ kind: 'capsule', capsule })}
                            >
                              <PencilLine size={14} aria-hidden="true" />
                            </Button>
                            <Button
                              variant="subtle"
                              size="icon-sm"
                              aria-label={capsule.enabled ? `Masquer ${capsule.adminLabel}` : `Afficher ${capsule.adminLabel}`}
                              aria-pressed={capsule.enabled}
                              title={capsule.enabled ? 'Masquer' : 'Afficher'}
                              className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                              onClick={() => void handleToggleCapsule(capsule)}
                            >
                              {capsule.enabled ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
                            </Button>
                          </>
                        )}

                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === 0}
                          aria-label={`Monter ${rowTitle}`}
                          title={`Monter ${rowTitle}`}
                          className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                          onClick={() => void handleMoveSlideByStep(slideId, -1)}
                        >
                          <ChevronUp size={14} aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === orderedSlides.length - 1}
                          aria-label={`Descendre ${rowTitle}`}
                          title={`Descendre ${rowTitle}`}
                          className="min-w-8 min-h-8 p-1.5 sm:min-w-9 sm:min-h-9 sm:p-2"
                          onClick={() => void handleMoveSlideByStep(slideId, 1)}
                        >
                          <ChevronDown size={14} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {isBusyVideo && videoProgress && (
                      <div
                        data-testid={`public-video-progress-${slideId}`}
                        className="w-full pt-1.5 border-t border-app-card-border/60 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-app-primary-ink">{videoProgress.label}</span>
                          <span className="font-mono font-bold text-app-text-muted tabular-nums">
                            {videoProgress.percent}%
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={videoProgress.label}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={videoProgress.percent}
                          className="h-1.5 w-full rounded-full bg-app-card border border-app-card-border overflow-hidden"
                        >
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-200"
                            style={{ width: `${videoProgress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-app-card-border/70 flex items-center justify-end gap-2 flex-wrap">
              <span className="text-xs font-semibold text-app-text-muted mr-1">Durée</span>
              <div className="flex items-center gap-1.5">
                {([8, 12, 16] as const).map((sec) => {
                  const active = mediaConfig.slideDurationSec === sec;
                  return (
                    <Button
                      key={sec}
                      variant="subtle"
                      size="sm"
                      aria-pressed={active}
                      onClick={() => void updateMediaConfig({ slideDurationSec: sec })}
                      className={
                        active
                          ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                          : ''
                      }
                    >
                      <span>{sec} s</span>
                    </Button>
                  );
                })}
              </div>
            </div>
          </Card>
        );
      }

      if (event.type === 'install_fest_linux') {
        return (
          <Card padding="md" className="space-y-4">
            <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
              <Terminal size={17} className="text-app-primary-ink" aria-hidden="true" />
              <span>Distributions Linux proposées</span>
            </h3>
            <form onSubmit={handleAddDistro} className="flex gap-2">
              <input
                type="text"
                value={newDistro}
                onChange={(e) => setNewDistro(e.target.value)}
                placeholder="Ex. Pop!_OS"
                className={`${fieldInputClass} flex-1 min-w-0`}
              />
              <Button type="submit" variant="primary" size="md">
                <Plus size={15} aria-hidden="true" />
                <span>Ajouter</span>
              </Button>
            </form>
            <div className="flex flex-wrap gap-2">
              {distros.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border text-xs font-semibold text-app-text"
                >
                  <span>{d}</span>
                  <button
                    type="button"
                    aria-label={`Retirer ${d}`}
                    onClick={() => void handleRemoveDistro(d)}
                    className="text-app-text-muted hover:text-danger cursor-pointer"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          </Card>
        );
      }

      if (event.type === 'reparothon') {
        const displayConfig = resolvePublicDisplayConfig(event);
        const updateDisplayConfig = async (patch: Partial<ReturnType<typeof resolvePublicDisplayConfig>>) => {
          await onSaveEvent({
            ...event,
            extraData: {
              ...(event.extraData || {}),
              publicDisplayConfig: { ...displayConfig, ...patch }
            }
          });
        };
        return (
          <div className="space-y-4">
            <Card padding="md" className="space-y-3">
              <h3 className="font-display font-bold text-base text-app-text">Écran Public (projecteur)</h3>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant={displayConfig.autoRotate && !displayConfig.pinnedSlide ? 'primary' : 'secondary'}
                  onClick={() =>
                    void updateDisplayConfig({ pinnedSlide: null, autoRotate: !displayConfig.autoRotate })
                  }
                >
                  <span>{displayConfig.autoRotate && !displayConfig.pinnedSlide ? 'Rotation auto (12 s)' : 'Rotation en pause'}</span>
                </Button>
                {PUBLIC_SLIDE_ORDER.map((slide) => {
                  const isPinned = displayConfig.pinnedSlide === slide.id;
                  return (
                    <Button
                      key={slide.id}
                      size="sm"
                      variant={isPinned ? 'primary' : 'subtle'}
                      data-testid={`settings-pin-slide-${slide.id}`}
                      onClick={() =>
                        void updateDisplayConfig({
                          pinnedSlide: isPinned ? null : slide.id
                        })
                      }
                    >
                      <span>{slide.label}</span>
                    </Button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                <span className="text-app-text-muted font-semibold tabular-nums">
                  Objectif du jour : <strong className="text-app-text">{displayConfig.dailyTargetDevices}</strong> appareils
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() =>
                      void updateDisplayConfig({
                        dailyTargetDevices: Math.max(5, displayConfig.dailyTargetDevices - 5)
                      })
                    }
                  >
                    -5
                  </Button>
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() =>
                      void updateDisplayConfig({
                        dailyTargetDevices: displayConfig.dailyTargetDevices + 5
                      })
                    }
                  >
                    +5
                  </Button>
                </div>
              </div>
            </Card>

            <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Library size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                <span className="font-display font-bold text-sm text-app-text">
                  Guides de réparation hors-ligne
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigateToSection('ressources')}
              >
                <span>Gérer dans Ressources</span>
                <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </Card>
          </div>
        );
      }

      return (
        <Card padding="md" className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base text-app-text">Options de l'activité</h3>
          <Badge tone="neutral">Standard</Badge>
        </Card>
      );
    }

    if (sectionId === 'cloture') {
      return (
        <Card padding="md" className="space-y-3 border-danger-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-danger">Clôture &amp; Suppression</h3>
            <Badge tone={EVENT_STATUS_TONES[status]}>{EVENT_STATUS_LABELS[status]}</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {status !== 'archive' && (
              <Button variant="secondary" size="md" onClick={() => void handleQuickStatus('archive')}>
                <Archive size={15} aria-hidden="true" />
                <span>Archiver l'événement</span>
              </Button>
            )}
            <Button variant="danger" size="md" onClick={() => void handleDeleteCurrentEvent()}>
              <Trash2 size={15} aria-hidden="true" />
              <span>Supprimer définitivement</span>
            </Button>
          </div>
        </Card>
      );
    }

    if (sectionId === 'donnees') {
      return (
        <DataExchangeHub
          activeEvent={event}
          allEvents={allEvents}
          initialSubTab={dataSubTab}
          initialScopeId={dataScopeId ?? event.id}
          importBundle={importBundle}
          onCancelImport={onCancelImport}
          onImportCommitted={onImportCommitted}
          onTriggerFileImport={() => onTriggerImport?.()}
          onCreateEventFromRestarters={onCreateEventFromRestarters}
          sqliteStatus={sqliteStatus}
          sqliteSavedAt={sqliteSavedAt}
          fileBackupState={fileBackupState}
          onFileBackupClick={onFileBackupClick}
        />
      );
    }

    if (sectionId === 'reseau') {
      return (
        <NetworkDevicesPanel
          activeEvent={event}
          allEvents={allEvents}
          onSaveEvent={onSaveEvent}
          onStartHost={onStartHost}
          onLeaveSession={onLeaveSession}
          onJoinedSession={onJoinedSession}
          netStatus={netStatus}
          sessionCode={sessionCode}
          syncColor={syncColor}
          proposedJoinCode={proposedJoinCode}
          mismatchedClientVersions={mismatchedClientVersions}
          currentVersion={currentVersion}
          isTablet={isMobileDevice}
          deferredPwaPrompt={deferredPwaPrompt}
          onInstallPwa={onInstallPwa}
          isStandalonePwa={isStandalonePwa}
          initialSubTab={networkSubTab}
        />
      );
    }

    if (sectionId === 'ressources') {
      return <ResourcesHubPanel activeEventId={event.id} />;
    }

    // Section 'systeme'
    return (
      <SystemSettingsPanel
        event={event}
        onSaveEvent={onSaveEvent}
        isLightTheme={isLightTheme}
        onToggleTheme={onToggleTheme}
        currentVersion={currentVersion}
        availableRelease={hasVisibleUpdate ? availableRelease : null}
        isCheckingUpdate={isCheckingUpdate}
        onCheckUpdates={onCheckUpdates}
        isUpdateBlocked={isUpdateBlocked || Boolean(sessionCode)}
        onPostponeUpdate={onPostponeUpdate}
        onIgnoreUpdate={onIgnoreUpdate}
        onTriggerUpdate={onTriggerUpdate}
        isX40AutoUpdate={isX40AutoUpdate}
        isUpdatingX40={isUpdatingX40}
        onOpenPublicWindow={onOpenPublicWindow}
      />
    );
  };

  const eventSections = sections.filter((s) => s.group === 'event');
  const adminSections = sections.filter((s) => s.group === 'admin');
  const activeMobileMeta = sections.find((s) => s.id === mobileSection);

  const renderMobileGroup = (title: string, items: SectionMeta[]) => (
    <div className="space-y-2">
      <h3 className="px-1 text-micro font-bold text-app-text-muted">{title}</h3>
      <div className="space-y-2">
        {items.map((sec) => {
          const Icon = sec.icon;
          return (
            <button
              key={sec.id}
              type="button"
              data-testid={`settings-nav-${sec.id}`}
              onClick={() => setMobileSection(sec.id)}
              className="relative w-full min-h-14 px-3.5 py-2.5 rounded-2xl surface-card hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2.5 cursor-pointer"
            >
              {holidayEnabled && <HolidaySnowCap variant="medium" />}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="w-9 h-9 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className="font-display font-bold text-sm text-app-text leading-snug text-balance break-words">
                  {sec.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {renderSectionBadge(sec.id, false)}
                <ChevronRight size={17} className="text-app-text-muted shrink-0" aria-hidden="true" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!isDesktop) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {mobileSection === null ? (
          <ScrollZone className="flex-1 min-h-0 pt-2">
            <div className="space-y-5 pb-2">
              {renderMobileGroup('Cet événement', eventSections)}
              {renderMobileGroup('Administration', adminSections)}
            </div>
          </ScrollZone>
        ) : (
          <>
            <div className="shrink-0 flex items-center gap-2">
              <Button size="sm" variant="subtle" onClick={() => setMobileSection(null)}>
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Réglages</span>
              </Button>
              <h2 className="font-display font-bold text-base text-app-text text-balance">
                {activeMobileMeta?.label}
              </h2>
            </div>
            <ScrollZone className="flex-1 min-h-0 pt-2 pb-2">
              {renderSectionContent(mobileSection)}
            </ScrollZone>
          </>
        )}
      </div>
    );
  }

  const renderDesktopGroup = (title: string, items: SectionMeta[]) => (
    <div className="space-y-1.5">
      <div className="px-2 pt-1 text-micro font-bold text-app-text-muted">{title}</div>
      {items.map((sec) => {
        const Icon = sec.icon;
        const active = desktopSection === sec.id;
        return (
          <button
            key={sec.id}
            type="button"
            data-testid={`settings-nav-${sec.id}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => setDesktopSection(sec.id)}
            className={`w-full min-h-11 px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors duration-150 ${
              active
                ? 'bg-primary text-secondary border-primary font-bold shadow-xs'
                : 'bg-app-card text-app-text border-app-card-border hover:border-app-primary-soft-border'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0 flex-1">
              <Icon
                size={16}
                className={active ? 'text-secondary shrink-0' : 'text-app-primary-ink shrink-0'}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-display leading-snug text-balance break-words">
                {sec.label}
              </span>
            </span>
            {renderSectionBadge(sec.id, active)}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex-1 min-h-0 grid grid-cols-12 gap-4">
      <ScrollZone className="col-span-4 xl:col-span-3 space-y-4 pr-1">
        {renderDesktopGroup('Cet événement', eventSections)}
        <div className="border-t border-app-card-border pt-2">
          {renderDesktopGroup('Administration', adminSections)}
        </div>
      </ScrollZone>
      <ScrollZone className="col-span-8 xl:col-span-9 min-h-0 pt-1 pb-2">
        {renderSectionContent(desktopSection)}
      </ScrollZone>
    </div>
  );
}
