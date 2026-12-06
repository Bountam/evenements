import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Check,
  ChevronRight,
  Database,
  FileSpreadsheet,
  Gift,
  HardDriveDownload,
  Info,
  Library,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Terminal,
  Trash2,
  Users,
  Wifi
} from 'lucide-react';
import type { EventSettings, EventStatus, Technician } from '../../types';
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
import type { FileBackupState } from '../../utils/backupFile';
import type { SqliteBackupStatus } from '../../utils/sqliteBackup';
import TabletPinSettings from '../tablette/TabletPinSettings';
import RestartersSettingsCard from './RestartersSettingsCard';
import {
  PUBLIC_SLIDE_ORDER,
  resolvePublicDisplayConfig
} from '../matrices/reparothon/PublicEngagementPanel';
import PrizeEditorModal from '../shared/PrizeEditorModal';
import Button from '../shared/Button';
import Card from '../shared/Card';
import Badge from '../shared/Badge';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { confirmDialog } from '../shared/ConfirmDialog';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

type SettingsSectionId = 'infos' | 'equipe' | 'options' | 'reseau' | 'exports';

interface AdminSettingsHubProps {
  event: EventSettings;
  allEvents: EventSettings[];
  onSaveEvent: (updated: EventSettings) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  onOpenImpactReport: () => void;
  onOpenNetModal: () => void;
  onOpenGuidesLibrary?: () => void;
  onOpenMobileInstall?: () => void;
  netStatus: string;
  sessionCode: string;
  syncColor: SyncIndicatorColor;
  sqliteStatus?: SqliteBackupStatus;
  sqliteSavedAt?: number | null;
  fileBackupState?: FileBackupState;
  onFileBackupClick?: () => void;
  isMobileDevice?: boolean;
}

const SECTIONS: {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: 'infos', label: 'Infos, État & Partenaires', description: 'Nom, date, lieu, statut et partenaire', icon: Info },
  { id: 'equipe', label: 'Équipe & Tables', description: 'Techniciens, tables et spécialités', icon: Users },
  { id: 'options', label: "Options de l'activité", description: 'Prix concours, distros Linux, guides', icon: SlidersHorizontal },
  { id: 'reseau', label: 'Réseau, Appareils & PIN', description: 'Synchronisation LAN, APK et code PIN', icon: Wifi },
  { id: 'exports', label: 'Rapports, Sauvegardes & Fin', description: 'Impact Excel, secours et suppression', icon: BarChart3 }
];

export default function AdminSettingsHub({
  event,
  allEvents,
  onSaveEvent,
  onDeleteEvent,
  onOpenImpactReport,
  onOpenNetModal,
  onOpenGuidesLibrary,
  onOpenMobileInstall,
  netStatus,
  sessionCode,
  syncColor,
  sqliteStatus = 'unavailable',
  sqliteSavedAt = null,
  fileBackupState = 'unsupported',
  onFileBackupClick,
  isMobileDevice = false
}: AdminSettingsHubProps) {
  const [desktopSection, setDesktopSection] = useState<SettingsSectionId>('infos');
  const [mobileSection, setMobileSection] = useState<SettingsSectionId | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Formulaire Infos & État
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(event.date);
  const [location, setLocation] = useState(event.location);
  const [place, setPlace] = useState(event.place || '');
  const [partner, setPartner] = useState(event.partner || '');
  const [status, setStatus] = useState<EventStatus>(() => resolveEventStatus(event));
  const [savingInfos, setSavingInfos] = useState(false);

  // Équipe & Tables
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [newTechName, setNewTechName] = useState('');
  const [newTechTable, setNewTechTable] = useState('');
  const [newTechSpecs, setNewTechSpecs] = useState<string[]>(['laptop']);

  // Options Concours / Install Fest
  const [prizeModalOpen, setPrizeModalOpen] = useState(false);
  const [newDistro, setNewDistro] = useState('');

  useEffect(() => {
    setName(event.name);
    setDate(event.date);
    setLocation(event.location);
    setPlace(event.place || '');
    setPartner(event.partner || '');
    setStatus(resolveEventStatus(event));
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
        status
      });
      showToast('Informations de l’événement enregistrées.', 'success');
    } finally {
      setSavingInfos(false);
    }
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
        </form>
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
        return (
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-app-text">Prix du concours</h3>
                <p className="text-xs text-app-text-muted">Affichés sur l'Écran Public et dans les résultats.</p>
              </div>
              <Button variant="primary" size="md" onClick={() => setPrizeModalOpen(true)}>
                <Gift size={15} aria-hidden="true" />
                <span>Modifier les prix</span>
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                <span className="text-micro font-semibold text-app-text-muted">1er prix (Meilleur chrono)</span>
                <p className="font-display font-bold text-sm text-app-text mt-0.5">{prizes.best.title}</p>
              </div>
              <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
                <span className="text-micro font-semibold text-app-text-muted">Tirage au sort</span>
                <p className="font-display font-bold text-sm text-app-text mt-0.5">{prizes.raffle.title}</p>
              </div>
            </div>
            <PrizeEditorModal
              isOpen={prizeModalOpen}
              prizes={prizes}
              onClose={() => setPrizeModalOpen(false)}
              onSave={async (next) => {
                await onSaveEvent({
                  ...event,
                  extraData: { ...(event.extraData || {}), ...serializeContestPrizes(next) }
                });
                setPrizeModalOpen(false);
                showToast('Prix mis à jour.', 'success');
              }}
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
              {!isMobileDevice && onOpenMobileInstall && (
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
          <h3 className="font-display font-bold text-base text-app-text">Sauvegardes locales</h3>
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
          </div>
        </Card>

        {!isMobileDevice && <RestartersSettingsCard />}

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

  const activeMobileMeta = SECTIONS.find((s) => s.id === mobileSection);

  if (!isDesktop) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {mobileSection === null ? (
          <ScrollZone className="flex-1 min-h-0">
            <div className="space-y-2.5 pb-2">
              {SECTIONS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setMobileSection(sec.id)}
                    className="w-full min-h-16 p-3.5 rounded-2xl surface-card hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                        <Icon size={18} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <span className="font-display font-bold text-sm text-app-text block truncate">
                          {sec.label}
                        </span>
                        <span className="text-xs text-app-text-muted block truncate">{sec.description}</span>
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
              <h2 className="font-display font-bold text-base text-app-text truncate">
                {activeMobileMeta?.label}
              </h2>
            </div>
            <ScrollZone className="flex-1 min-h-0">{renderSectionContent(mobileSection)}</ScrollZone>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 grid grid-cols-12 gap-4">
      <ScrollZone className="col-span-4 xl:col-span-3 space-y-1.5 pr-1">
        {SECTIONS.map((sec) => {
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
              <span className="text-xs sm:text-sm font-display truncate">{sec.label}</span>
            </button>
          );
        })}
      </ScrollZone>
      <ScrollZone className="col-span-8 xl:col-span-9 min-h-0">
        {renderSectionContent(desktopSection)}
      </ScrollZone>
    </div>
  );
}
