import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Film,
  Gift,
  GraduationCap,
  GripVertical,
  HardDriveDownload,
  HeartHandshake,
  ImagePlus,
  Info,
  Laptop,
  Library,
  MonitorUp,
  PencilLine,
  Plus,
  Recycle,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Sparkles,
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
import PublicCapsuleEditorModal from '../shared/PublicCapsuleEditorModal';
import KioskSystemPanel from './KioskSystemPanel';
import { fetchKioskSystemStatus } from '../../services/kioskSystemService';
import { getCompanionEndpoint } from '../../utils/sqliteBackup';
import {
  isDecemberNow,
  readLocalHolidayPreference,
  useHolidayMode,
  writeLocalHolidayPreference
} from '../../utils/holidayTheme';
import logoInsertechImage from '../../assets/logo-insertech.png';
import { fileToPartnerLogo } from '../../utils/partnerLogos';
import { db, registerSyncListener } from '../../db';
import { networkManager, type SyncIndicatorColor } from '../../network';
import {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  resolveEventStatus
} from '../../utils/eventStatus';
import { getContestPrizes, serializeContestPrizes } from '../../utils/prizes';
import { DEFAULT_DISTROS, getEventDistros } from '../../utils/installFest';
import { exportConsolidatedMultiEventXlsx } from '../../utils/impactReport';
import { exportEventsToOdoo, exportRegistrationsToOdoo } from '../../utils/odooEventExchange';
import { downloadMultiEventBackup, type FileBackupState } from '../../utils/backupFile';
import type { SqliteBackupStatus } from '../../utils/sqliteBackup';
import TabletPinSettings from '../tablette/TabletPinSettings';
import RestartersSettingsCard from './RestartersSettingsCard';
import {
  PUBLIC_SLIDE_ORDER,
  resolvePublicDisplayConfig
} from '../matrices/reparothon/PublicEngagementPanel';
import { isHolidayChaseEnabled, triggerHolidayChase } from '../../utils/holidayChase';
import PrizeEditorModal from '../shared/PrizeEditorModal';
import Button from '../shared/Button';
import Card from '../shared/Card';
import Badge from '../shared/Badge';
import ScrollZone from '../shared/ScrollZone';
import { HolidaySnowCap } from '../shared/HolidayDecorations';
import { showToast } from '../shared/Toast';
import { confirmDialog } from '../shared/ConfirmDialog';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

type SettingsSectionId = 'infos' | 'theme' | 'equipe' | 'options' | 'reseau' | 'poste' | 'exports';

interface AdminSettingsHubProps {
  event: EventSettings;
  allEvents: EventSettings[];
  onSaveEvent: (updated: EventSettings) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onOpenImpactReport: () => void;
  onTriggerImport?: () => void;
  onOpenNetModal: () => void;
  onOpenGuidesLibrary?: () => void;
  onOpenMobileInstall?: () => void;
  onOpenPublicWindow?: () => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  fileBackupState?: FileBackupState;
  onFileBackupClick?: () => void;
  isMobileDevice?: boolean;
  isUpdateBlocked?: boolean;
}

function getSectionsForEvent(
  eventType: EventSettings['type'],
  kioskSystemAvailable = false
): {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] {
  const list: {
    id: SettingsSectionId;
    label: string;
    description: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    { id: 'infos', label: 'Infos, État & Partenaires', description: 'Nom, date, lieu, statut et logos', icon: Info },
    { id: 'theme', label: 'Thème', description: 'Temps des Fêtes et apparence', icon: Snowflake },
    { id: 'equipe', label: 'Équipe & Tables', description: 'Techniciens, tables et spécialités', icon: Users },
    {
      id: 'options',
      label: eventType === 'kiosque_concours' ? "Configuration de l'écran public" : "Options de l'activité",
      description: eventType === 'kiosque_concours' ? 'Ordre, prix, vidéos et capsules' : 'Prix concours, distros Linux, guides',
      icon: eventType === 'kiosque_concours' ? MonitorUp : SlidersHorizontal
    },
    { id: 'reseau', label: 'Réseau, Appareils & PIN', description: 'Synchronisation LAN, APK et code PIN', icon: Wifi }
  ];
  if (kioskSystemAvailable) {
    list.push({
      id: 'poste',
      label: 'Poste Kiosque',
      description: 'Wi-Fi, audio, écrans, mises à jour et alimentation',
      icon: Laptop
    });
  }
  list.push({
    id: 'exports',
    label: 'Rapports, Sauvegardes & Fin',
    description: 'Impact Excel, secours et suppression',
    icon: BarChart3
  });
  return list;
}

export default function AdminSettingsHub({
  event,
  allEvents,
  onSaveEvent,
  onDeleteEvent,
  onOpenImpactReport,
  onTriggerImport,
  onOpenNetModal,
  onOpenGuidesLibrary,
  onOpenMobileInstall,
  onOpenPublicWindow,
  netStatus,
  sessionCode,
  syncColor,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  onFileBackupClick,
  isMobileDevice = false,
  isUpdateBlocked = false
}: AdminSettingsHubProps) {
  const [desktopSection, setDesktopSection] = useState<SettingsSectionId>('infos');
  const [mobileSection, setMobileSection] = useState<SettingsSectionId | null>(null);
  const [kioskSystemAvailable, setKioskSystemAvailable] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    if (!getCompanionEndpoint()) return;
    let active = true;
    void fetchKioskSystemStatus().then((st) => {
      if (active) setKioskSystemAvailable(Boolean(st.available));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const sections = getSectionsForEvent(event.type, kioskSystemAvailable);
  const holidayEnabled = useHolidayMode(event);
  const holidayChaseEnabled = isHolidayChaseEnabled(event);
  const hasExplicitHolidaySetting =
    typeof event.extraData?.holidayMode === 'boolean' || readLocalHolidayPreference() !== null;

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

  // Options Concours / Install Fest / Médias Écran Public
  const [prizeModalOpen, setPrizeModalOpen] = useState(false);
  const [editingCapsule, setEditingCapsule] = useState<PublicCapsuleContent | null>(null);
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
      showToast("Impossible de charger ce logo.", 'warning');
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
      showToast("Impossible de remplacer ce logo.", 'warning');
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

  const handleToggleHolidayMode = async (next: boolean) => {
    writeLocalHolidayPreference(next);
    await onSaveEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        holidayMode: next
      }
    });
    showToast(
      next ? 'Mode Temps des Fêtes activé sur cet événement.' : 'Mode Temps des Fêtes désactivé.',
      'success'
    );
  };

  const handleResetHolidayAuto = async () => {
    writeLocalHolidayPreference(null);
    const nextExtra = { ...(event.extraData || {}) };
    delete nextExtra.holidayMode;
    await onSaveEvent({
      ...event,
      extraData: nextExtra
    });
    showToast(
      isDecemberNow()
        ? 'Mode automatique rétabli (actif en décembre).'
        : 'Mode automatique rétabli (actif uniquement en décembre).',
      'success'
    );
  };

  const handleToggleHolidayChase = async (next: boolean) => {
    await onSaveEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        holidayChaseEnabled: next
      }
    });
    showToast(
      next
        ? 'Poursuite du Grinch et du Père Noël activée sur l’Écran Public.'
        : 'Poursuite de Noël désactivée sur l’Écran Public.',
      'success'
    );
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
            <div className="space-y-1">
              <h3 className="font-display font-bold text-base text-app-text text-balance">
                Logos de l'événement et des partenaires
              </h3>
              <p className="text-xs text-app-text-muted text-balance">
                Personnalisez le logo affiché en en-tête et ajoutez ou remplacez des logos de partenaires.
              </p>
            </div>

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
                    {brandLogo ? 'Logo personnalisé actif' : 'Logo Insertech par défaut'}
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
                <div>
                  <span className={fieldLabelClass}>Logos des partenaires ({partnerLogos.length})</span>
                  <p className="text-xs text-app-text-muted">
                    Affichés sur l'Écran Public et dans l'en-tête avec « Propulsé avec ».
                  </p>
                </div>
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
                  Aucun logo partenaire ajouté pour le moment.
                </div>
              )}
            </div>
          </Card>
        </form>
      );
    }

    if (sectionId === 'theme') {
      return (
        <div className="space-y-4">
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="w-9 h-9 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                    <Snowflake size={18} aria-hidden="true" />
                  </span>
                  <h3 className="font-display font-bold text-base sm:text-lg text-app-text">
                    Mode Temps des Fêtes
                  </h3>
                  <Badge tone={holidayEnabled ? 'primary' : 'neutral'}>
                    {holidayEnabled ? 'Activé' : 'Désactivé'}
                  </Badge>
                </div>
                <p className="text-xs text-app-text-muted text-balance">
                  {hasExplicitHolidaySetting
                    ? 'Réglage manuel synchronisé entre le poste hôte, les tablettes et l’Écran Public.'
                    : isDecemberNow()
                      ? 'Automatique en décembre : actif par défaut pour les marchés de Noël, désactivé dès janvier.'
                      : 'Automatique : s’activera automatiquement en décembre ou dès activation manuelle.'}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border text-xs text-app-text-muted space-y-1">
              <p className="font-semibold text-app-text">Ce que comprend le thème hivernal :</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Guirlande scintillante discrète sous les en-têtes.</li>
                <li>Effet de givre cristallin tout autour de l’écran.</li>
                <li>Flocons animés légers sur tablettes pour garder une parfaite lisibilité, plus visibles sur l’Écran Public.</li>
                <li>Touches festives sur les cartes de prix et les moments de célébration.</li>
                <li>Poursuite surprise sur l’Écran Public (Grinch et Père Noël toutes les 4 à 6 min).</li>
              </ul>
            </div>

            {holidayEnabled && (
              <div className="p-3.5 rounded-xl bg-app-surface-subtle border border-app-card-border space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-sm text-app-text">
                        Poursuite surprise sur l’Écran Public
                      </span>
                      <Badge tone={holidayChaseEnabled ? 'primary' : 'neutral'}>
                        {holidayChaseEnabled ? 'Activée' : 'Désactivée'}
                      </Badge>
                    </div>
                    <p className="text-xs text-app-text-muted">
                      Passage furtif du Grinch poursuivi par le Père Noël toutes les 4 à 6 min au bas de l’Écran Public.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant={holidayChaseEnabled ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => void handleToggleHolidayChase(!holidayChaseEnabled)}
                  >
                    <span>{holidayChaseEnabled ? 'Désactiver la poursuite' : 'Activer la poursuite'}</span>
                  </Button>
                  {holidayChaseEnabled && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        triggerHolidayChase(event.id);
                        showToast('Poursuite de Noël lancée sur l’Écran Public.', 'success');
                      }}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>Tester l’animation de Noël</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={holidayEnabled ? 'secondary' : 'primary'}
                size="md"
                onClick={() => void handleToggleHolidayMode(!holidayEnabled)}
              >
                <Snowflake size={15} aria-hidden="true" />
                <span>{holidayEnabled ? 'Désactiver le mode Fêtes' : 'Activer le mode Fêtes'}</span>
              </Button>
              {hasExplicitHolidaySetting && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => void handleResetHolidayAuto()}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Revenir au mode automatique (décembre)</span>
                </Button>
              )}
            </div>
          </Card>
        </div>
      );
    }

    if (sectionId === 'equipe') {
      const supportsTeam = event.type === 'reparothon' || event.type === 'install_fest_linux';
      if (!supportsTeam) {
        return (
          <Card padding="md" className="space-y-2">
            <h3 className="font-display font-bold text-base text-app-text">Équipe terrain</h3>
            <p className="text-xs text-app-text-muted">
              Pour ce format d’activité, les animateurs rejoignent simplement l’événement avec leur nom depuis leur appareil ou l’onglet Rôles.
            </p>
          </Card>
        );
      }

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
              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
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
                  <span className="font-display font-bold text-sm text-app-text block truncate">
                    {tech.tableNumber ? `Table ${tech.tableNumber} • ` : ''}
                    {tech.name}
                  </span>
                  <span className="text-micro text-app-text-muted block truncate">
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

        return (
          <Card padding="md" className="space-y-4">
            <div>
              <h3 className="font-display font-bold text-base text-app-text flex items-center gap-2">
                <MonitorUp size={16} className="text-app-primary-ink" aria-hidden="true" />
                <span>Configuration de l'écran public</span>
              </h3>
              <p className="text-xs text-app-text-muted mt-0.5">
                Glissez les lignes pour choisir l’ordre d’affichage. Chaque vidéo joue plein cadre sans texte jusqu’à la fin.
              </p>
            </div>

            {/* Liste légère des 7 diapositives avec glisser-déposer */}
            <div role="list" aria-label="Ordre des diapositives de l'écran public" className="space-y-3.5 pt-2">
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
                    {/* Pastille d'état en haut à droite sans cerne inférieur (conteneur flex + overflow-hidden) */}
                    <div className="absolute -top-2.5 right-2.5 z-10 flex rounded-lg bg-app-card overflow-hidden shadow-xs">
                      <Badge tone={isVisible ? 'success' : 'neutral'} className="flex items-center text-micro px-2 py-0.5 leading-none">
                        <span>{statusLabel}</span>
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-2 w-full">
                    {/* Gauche : poignée + rang + icône + type de diapositive */}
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

                    {/* Droite : boutons icônes seuls (Modifier + Œil + Flèches) sur la même ligne */}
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
                            onClick={() => setPrizeModalOpen(true)}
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
                            onClick={() => setEditingCapsule(capsule)}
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

            {/* Cadence d'affichage (rotation toujours active) */}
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

            <PrizeEditorModal
              isOpen={prizeModalOpen}
              prizes={prizes}
              onClose={() => setPrizeModalOpen(false)}
              onSave={async (next) => {
                const currentEvent = (await db.events.get(event.id)) || event;
                const cleanExtra = { ...(currentEvent.extraData || {}) } as Record<string, any>;
                delete cleanExtra.best;
                delete cleanExtra.raffle;
                await onSaveEvent({
                  ...currentEvent,
                  extraData: { ...cleanExtra, contestPrizes: serializeContestPrizes(next) }
                });
                setPrizeModalOpen(false);
                showToast('Prix mis à jour.', 'success');
              }}
            />

            <PublicCapsuleEditorModal
              capsule={editingCapsule}
              onClose={() => setEditingCapsule(null)}
              onSave={handleSaveCapsule}
            />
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
              <h3 className="font-display font-bold text-base text-app-text">Guides de réparation hors-ligne</h3>
              <p className="text-xs text-app-text-muted">
                Pré-téléchargez les fiches iFixit et gérez les guides distribués sur les tablettes des réparateurs.
              </p>
              {onOpenGuidesLibrary ? (
                <Button variant="primary" size="md" onClick={onOpenGuidesLibrary}>
                  <Library size={15} aria-hidden="true" />
                  <span>Ouvrir la bibliothèque hors-ligne</span>
                </Button>
              ) : (
                <p className="text-xs text-app-text-muted">
                  La gestion de la bibliothèque complète est disponible sur le PC hôte.
                </p>
              )}
            </Card>

            <Card padding="md" className="space-y-3">
              <h3 className="font-display font-bold text-base text-app-text">Écran Public (projecteur)</h3>
              <p className="text-xs text-app-text-muted">
                Pilotez la diapositive affichée, la rotation automatique (12 s) et l’objectif du jour sur le projecteur.
              </p>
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
          </div>
        );
      }

      return (
        <Card padding="md" className="space-y-2">
          <h3 className="font-display font-bold text-base text-app-text">Options de formation</h3>
          <p className="text-xs text-app-text-muted">
            Utilisez l'onglet Rôles pour passer rapidement en mode Formateur (Avant / Pendant / Après) ou Accueil.
          </p>
        </Card>
      );
    }

    if (sectionId === 'reseau') {
      return (
        <div className="space-y-4">
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-app-text">Réseau local & Tablettes</h3>
                <p className="text-xs text-app-text-muted">
                  Statut : {netStatus} {sessionCode ? `• Code ${sessionCode}` : ''}
                </p>
              </div>
              <Badge tone={syncColor === 'blue' ? 'info' : syncColor === 'yellow' ? 'warning' : 'danger'}>
                {syncColor === 'blue' ? 'Synchronisé' : syncColor === 'yellow' ? 'En cours' : 'Local'}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="md" onClick={onOpenNetModal}>
                <Wifi size={15} aria-hidden="true" />
                <span>Gérer la connexion LAN / QR</span>
              </Button>
              {onOpenMobileInstall && (
                <Button variant="secondary" size="md" onClick={onOpenMobileInstall}>
                  <Smartphone size={15} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Installer l’APK sur tablette (QR)</span>
                </Button>
              )}
            </div>
          </Card>

          <Card padding="md">
            <TabletPinSettings event={event} onSave={onSaveEvent} />
          </Card>
        </div>
      );
    }

    if (sectionId === 'poste') {
      return (
        <KioskSystemPanel
          onOpenPublicWindow={onOpenPublicWindow}
          isUpdateBlocked={isUpdateBlocked || Boolean(sessionCode)}
        />
      );
    }

    // Section 'exports'
    return (
      <div className="space-y-4">
        <Card padding="md" className="space-y-3">
          <h3 className="font-display font-bold text-base text-app-text">Rapport d'Impact & Exports</h3>
          <p className="text-xs text-app-text-muted">
            Exportez les données complètes (Excel multi-onglets, Markdown, LaTeX, CSV, JSON) et les métriques environnementales.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="md" data-testid="btn-open-impact-report" onClick={onOpenImpactReport}>
              <BarChart3 size={15} aria-hidden="true" />
              <span>Rapport d'Impact & Exports</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              data-testid="btn-settings-export-odoo"
              onClick={async () => {
                try {
                  const res = await exportEventsToOdoo([event.id], 'xlsx');
                  if (res.status === 'enregistre') showToast(`Événement Odoo : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Odoo.", 'error');
                }
              }}
            >
              <FileSpreadsheet size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Événement Odoo (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              data-testid="btn-settings-export-odoo-registrations"
              onClick={async () => {
                try {
                  const res = await exportRegistrationsToOdoo([event.id], 'xlsx', { includeAnswers: false });
                  if (res.status === 'enregistre') showToast(`Participants Odoo (${res.participantCount}) : ${res.fileName}`, 'success');
                } catch {
                  showToast("Erreur lors de l'export Participants Odoo.", 'error');
                }
              }}
            >
              <Users size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Participants Odoo (.xlsx)</span>
            </Button>
            {onTriggerImport && (
              <Button variant="secondary" size="md" data-testid="btn-settings-import-file" onClick={onTriggerImport}>
                <Upload size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Importer / Mettre à jour (Odoo, Excel, JSON)</span>
              </Button>
            )}
            {allEvents.length > 1 && (
              <Button
                variant="secondary"
                size="md"
                onClick={async () => {
                  try {
                    const file = await exportConsolidatedMultiEventXlsx(allEvents.map((e) => e.id));
                    showToast(`Bilan consolidé exporté : ${file}`, 'success');
                  } catch {
                    showToast("Erreur lors de l'export consolidé.", 'error');
                  }
                }}
              >
                <FileSpreadsheet size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Bilan consolidé ({allEvents.length} événements)</span>
              </Button>
            )}
          </div>
        </Card>

        <Card padding="md" className="space-y-3">
          <h3 className="font-display font-bold text-base text-app-text">Sauvegardes locales & transfert PC</h3>
          <div className="flex flex-wrap gap-2 items-center">
            {sqliteStatus !== 'unavailable' && (
              <Badge tone={sqliteStatus === 'error' ? 'warning' : 'success'}>
                <Database size={13} aria-hidden="true" />
                <span>
                  {sqliteStatus === 'error'
                    ? 'SQLite hors ligne'
                    : `SQLite à jour${sqliteSavedAt ? ` (${new Date(sqliteSavedAt).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })})` : ''}`}
                </span>
              </Badge>
            )}
            {fileBackupState !== 'unsupported' && onFileBackupClick && (
              <Button variant="secondary" size="sm" onClick={onFileBackupClick}>
                <HardDriveDownload size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>{fileBackupState === 'on' ? 'Secours disque actif' : 'Configurer fichier de secours'}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              data-testid="btn-settings-multi-json"
              onClick={async () => {
                try {
                  const res = await downloadMultiEventBackup(allEvents.map((e) => e.id));
                  if (res.status === 'enregistre') {
                    showToast(`Sauvegarde JSON (${res.count} événements) : ${res.fileName}`, 'success');
                  }
                } catch {
                  showToast('Erreur lors de la sauvegarde JSON.', 'error');
                }
              }}
            >
              <HardDriveDownload size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Sauvegarde JSON ({allEvents.length} événement{allEvents.length > 1 ? 's' : ''})</span>
            </Button>
          </div>
        </Card>

        <RestartersSettingsCard />

        <Card padding="md" className="space-y-3 border-danger-border">
          <h3 className="font-display font-bold text-base text-danger">Clôture & Suppression</h3>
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
      </div>
    );
  };

  const activeMobileMeta = sections.find((s) => s.id === mobileSection);

  if (!isDesktop) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {mobileSection === null ? (
          <ScrollZone className="flex-1 min-h-0 pt-3.5">
            <div className="space-y-4 pb-2">
              {sections.map((sec) => {
                const Icon = sec.icon;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setMobileSection(sec.id)}
                    className="relative w-full min-h-16 p-3.5 rounded-2xl surface-card hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    {holidayEnabled && <HolidaySnowCap variant="medium" />}
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                        <Icon size={18} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <span className="font-display font-bold text-sm text-app-text block leading-snug">
                          {sec.label}
                        </span>
                        <span className="text-xs text-app-text-muted block leading-snug">{sec.description}</span>
                      </div>
                    </div>
                    <ChevronRight size={17} className="text-app-text-muted shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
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
            <ScrollZone className="flex-1 min-h-0 pt-3.5">{renderSectionContent(mobileSection)}</ScrollZone>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 grid grid-cols-12 gap-4">
      <ScrollZone className="col-span-4 xl:col-span-3 space-y-1.5 pr-1">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const active = desktopSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setDesktopSection(sec.id)}
              className={`w-full min-h-12 px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors duration-150 ${
                active
                  ? 'bg-primary text-secondary border-primary font-bold shadow-xs'
                  : 'bg-app-card text-app-text border-app-card-border hover:border-app-primary-soft-border'
              }`}
            >
              <Icon size={16} className={active ? 'text-secondary' : 'text-app-primary-ink'} aria-hidden="true" />
              <span className="text-xs sm:text-sm font-display leading-snug">{sec.label}</span>
            </button>
          );
        })}
      </ScrollZone>
      <ScrollZone className="col-span-8 xl:col-span-9 min-h-0 pt-3.5">
        {renderSectionContent(desktopSection)}
      </ScrollZone>
    </div>
  );
}
