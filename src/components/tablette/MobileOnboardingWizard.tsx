import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ClipboardList,
  Wrench,
  HandHeart,
  GraduationCap,
  Timer,
  MonitorSmartphone,
  ArrowLeft,
  Calendar,
  MapPin,
  Check,
  Plus
} from 'lucide-react';
import type { EventSettings, Technician, WorkRole } from '../../types';
import { db } from '../../db';
import { networkManager } from '../../network';
import {
  WORK_ROLE_LABELS,
  getEffectivePinLock,
  readMobileVolunteerName,
  saveMobileTechId,
  saveMobileVolunteerName
} from '../../utils/modeLock';
import ScrollZone from '../shared/ScrollZone';
import BrandLogo from '../shared/BrandLogo';
import { HolidayGarlandBar, HolidaySnowCap, HolidaySnowLayer } from '../shared/HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import RoleTileButton from '../shared/RoleTileButton';
import { getEventTypeLabel } from '../../utils/eventLabels';
import PinDialog from './PinDialog';
import { showToast } from '../shared/Toast';

interface MobileOnboardingWizardProps {
  activeEvents: EventSettings[];
  selectedEvent: EventSettings;
  onSelectEvent: (evt: EventSettings) => void;
  initialStep?: 'event' | 'role' | 'volunteer';
  onComplete: (result: { event: EventSettings; role: WorkRole; volunteerName: string; techId?: string }) => void;
  onLeaveSession: () => void;
}

interface RoleOptionDef {
  role: WorkRole;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

function getRolesForEvent(eventType: EventSettings['type']): RoleOptionDef[] {
  if (eventType === 'reparothon') {
    return [
      { role: 'accueil', description: 'Accueillir les participants, faire le triage, attribuer un billet et inscrire les appareils.', icon: ClipboardList },
      { role: 'reparateur', description: 'Prendre un appareil, faire le diagnostic avec le participant (30–45 min) et clôturer.', icon: Wrench },
      { role: 'assistant', description: "Répondre aux demandes d'aide et orienter les visiteurs.", icon: HandHeart },
      { role: 'kiosque_formulaire', description: 'Tablette libre-service pour les visiteurs (verrouillable PIN).', icon: MonitorSmartphone },
      { role: 'admin', description: 'Contrôle complet, carte des tables et gestion multi-événements (code requis).', icon: ShieldCheck }
    ];
  }
  if (eventType === 'kiosque_concours') {
    return [
      { role: 'juge', description: 'Chronométrer jusqu’à 2 joueurs devant vous et lancer un départ commun.', icon: Timer },
      { role: 'accueil', description: 'Gérer les inscriptions et accueillir les participants.', icon: ClipboardList },
      { role: 'kiosque_formulaire', description: 'Tablette libre-service pour l’inscription au concours (verrouillable PIN).', icon: MonitorSmartphone },
      { role: 'admin', description: 'Toutes les pistes, tirage au sort, prix et exports (code requis).', icon: ShieldCheck }
    ];
  }
  if (eventType === 'install_fest_linux') {
    return [
      { role: 'accueil', description: 'Accueillir les visiteurs et suivre les installations.', icon: ClipboardList },
      { role: 'reparateur', description: 'Installer Linux sur les ordinateurs des participants.', icon: Wrench },
      { role: 'kiosque_formulaire', description: 'Formulaire d’inscription seul pour les visiteurs (verrouillable PIN).', icon: MonitorSmartphone },
      { role: 'admin', description: 'Gestion complète des bénévoles et exports (code requis).', icon: ShieldCheck }
    ];
  }
  return [
    { role: 'formateur', description: 'Évaluer les participants Avant / Pendant / Après la formation.', icon: GraduationCap },
    { role: 'accueil', description: 'Inscrire les participants et confirmer les présences.', icon: ClipboardList },
    { role: 'kiosque_formulaire', description: 'Formulaire d’inscription seul pour les participants (verrouillable PIN).', icon: MonitorSmartphone },
    { role: 'admin', description: 'Gestion complète, bilan et exports (code requis).', icon: ShieldCheck }
  ];
}

function getVolunteerSubmitLabel(role: WorkRole): string {
  if (role === 'juge') return "M'enregistrer comme animateur juge du défi techno";
  return `M'enregistrer comme ${WORK_ROLE_LABELS[role].toLowerCase()}`;
}

export default function MobileOnboardingWizard({
  activeEvents,
  selectedEvent,
  onSelectEvent,
  initialStep,
  onComplete,
  onLeaveSession
}: MobileOnboardingWizardProps) {
  const hasMultipleEvents = activeEvents.length > 1;
  const holidayEnabled = useHolidayMode(selectedEvent);
  const [step, setStep] = useState<'event' | 'role' | 'volunteer'>(() => {
    if (initialStep) return initialStep;
    return hasMultipleEvents ? 'event' : 'role';
  });
  const [eventConfirmed, setEventConfirmed] = useState<boolean>(
    Boolean(initialStep && initialStep !== 'event')
  );
  const [pendingRole, setPendingRole] = useState<WorkRole>('accueil');
  const [showAdminPin, setShowAdminPin] = useState(false);

  // Identification rapide (1 seul champ Nom, prénom ou surnom) — accepté même si introuvable dans la BD
  const [volunteerDisplayName, setVolunteerDisplayName] = useState(() => readMobileVolunteerName());
  const [nameError, setNameError] = useState('');

  // Fiche technique dédiée au Réparateur (Nom/surnom + Table + Capacités techniques)
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [techTable, setTechTable] = useState<string>('');
  const [techSpecs, setTechSpecs] = useState<string[]>(['laptop']);
  const [techSoftwareSpecs, setTechSoftwareSpecs] = useState<string[]>(['windows']);

  useEffect(() => {
    if (!hasMultipleEvents && step === 'event') {
      setStep('role');
    } else if (!initialStep && !eventConfirmed && hasMultipleEvents && step === 'role') {
      setStep('event');
    }
  }, [hasMultipleEvents, step, initialStep, eventConfirmed]);

  const totalSteps = hasMultipleEvents ? 3 : 2;
  const stepNumber = step === 'event' ? 1 : step === 'role' ? (hasMultipleEvents ? 2 : 1) : (hasMultipleEvents ? 3 : 2);
  const stepLabel = step === 'event' ? 'Événement' : step === 'role' ? 'Votre rôle' : 'Votre nom';

  useEffect(() => {
    if (pendingRole === 'reparateur') {
      db.technicians
        .where('eventId')
        .equals(selectedEvent.id)
        .toArray()
        .then((list) => setTechnicians(list))
        .catch(() => setTechnicians([]));
    }
  }, [pendingRole, selectedEvent.id]);

  const roleOptions = getRolesForEvent(selectedEvent.type);

  const handleChooseRole = (role: WorkRole) => {
    if (role === 'kiosque_formulaire') {
      onComplete({
        event: selectedEvent,
        role: 'kiosque_formulaire',
        volunteerName: readMobileVolunteerName() || 'Kiosque'
      });
      return;
    }
    if (role === 'admin') {
      setPendingRole('admin');
      setShowAdminPin(true);
      return;
    }
    setPendingRole(role);
    setNameError('');
    setStep('volunteer');
  };

  const handleQuickVolunteerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (volunteerDisplayName.length === 0) {
      setNameError('Indiquez votre nom ou surnom.');
      document.getElementById('mob-vol-displayName')?.focus();
      return;
    }
    const cleaned = volunteerDisplayName.trim().replace(/\s+/g, ' ');
    const finalName = cleaned || WORK_ROLE_LABELS[pendingRole];
    saveMobileVolunteerName(finalName);
    onComplete({
      event: selectedEvent,
      role: pendingRole,
      volunteerName: finalName
    });
  };

  const handlePickExistingTech = (tech: Technician) => {
    saveMobileTechId(tech.id);
    saveMobileVolunteerName(tech.name);
    onComplete({
      event: selectedEvent,
      role: 'reparateur',
      volunteerName: tech.name,
      techId: tech.id
    });
  };

  const handleCreateTech = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = volunteerDisplayName.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      showToast('Indiquez votre nom, prénom ou surnom.', 'warning');
      document.getElementById('mob-tech-name')?.focus();
      return;
    }
    const newTech: Technician = {
      id: 'tech-' + Math.random().toString(36).substring(2, 11),
      eventId: selectedEvent.id,
      name: cleaned,
      specialties: techSpecs,
      softwareSpecialties: techSoftwareSpecs,
      tableNumber: techTable ? Number(techTable) : null,
      status: 'libre',
      currentTicketId: null,
      createdAt: Date.now()
    };
    await networkManager.writeToDatabase('technicians', 'put', newTech);
    handlePickExistingTech(newTech);
  };

  return (
    <div className="h-dvh bg-app-bg text-app-text flex flex-col overflow-hidden relative">
      {holidayEnabled && <HolidaySnowLayer density="subtle" />}
      <header className="relative shrink-0 flex items-center justify-between gap-2 px-3 sm:px-6 pb-2 pt-[calc(0.5rem+var(--app-safe-top))] court:pb-1 court:pt-[calc(0.25rem+var(--app-safe-top))] clavier:pb-1 clavier:pt-[calc(0.25rem+var(--app-safe-top))] border-b border-app-card-border bg-app-header backdrop-blur-xs shadow-xs z-30">
        {holidayEnabled && <HolidayGarlandBar variant="compact" />}
        <button
          type="button"
          onClick={onLeaveSession}
          title="Menu principal"
          aria-label="Menu principal"
          className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 text-left cursor-pointer hover:opacity-90 transition-opacity duration-150"
        >
          <BrandLogo
            src={selectedEvent?.extraData?.brandLogo?.data}
            alt={selectedEvent?.extraData?.brandLogo?.name || 'Insertech'}
          />
          <div className="min-w-0">
            <p className="text-micro font-semibold text-app-primary-ink">
              <span className="sm:hidden">
                Étape {stepNumber} sur {totalSteps}
              </span>
              <span className="hidden sm:inline">
                Étape {stepNumber} sur {totalSteps} • {stepLabel}
              </span>
            </p>
            <h1 className="max-sm:hidden font-display font-bold text-base sm:text-lg text-balance leading-tight text-app-text">
              {selectedEvent.name}
            </h1>
          </div>
        </button>

        {step !== 'event' && (
          <Button
            size="md"
            variant="subtle"
            onClick={() => {
              if (step === 'volunteer') setStep('role');
              else if (step === 'role' && hasMultipleEvents) setStep('event');
              else onLeaveSession();
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Retour</span>
          </Button>
        )}
      </header>

      <ScrollZone as="main" kind="page" className={`relative z-10 flex-1 w-full max-w-4xl mx-auto px-3 sm:px-8 pt-6 sm:pt-8 pb-3 sm:pb-8 court:pt-4 court:pb-2 flex flex-col justify-center-safe gap-4 court:gap-2 ${holidayEnabled ? 'holiday-glass-surface' : ''}`}>
        {/* ÉTAPE 1 : ÉVÉNEMENT EN COURS (affichée uniquement si > 1 événement actif) */}
        {step === 'event' && (
          <section className="space-y-4">
            <h2 className="font-display font-bold text-lg sm:text-xl court:text-base text-center">
              1. Quel événement rejoignez-vous ?
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 court:grid-cols-3 gap-3 court:gap-2">
              {activeEvents.map((evt) => {
                const isSelected = evt.id === selectedEvent.id;
                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => {
                      setEventConfirmed(true);
                      onSelectEvent(evt);
                      setStep('role');
                    }}
                    className={`min-h-20 sm:min-h-28 court:min-h-16 p-4 sm:p-5 court:p-2.5 rounded-2xl border-2 text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors duration-150 shadow-xs ${
                      isSelected
                        ? 'bg-app-primary-soft border-primary text-app-text'
                        : 'bg-app-card border-app-card-border hover:border-app-primary-soft-border text-app-text'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display font-bold text-lg leading-tight">{evt.name}</span>
                      <Badge tone="primary">{getEventTypeLabel(evt.type)}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} className="text-app-primary-ink" />
                        {evt.date}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} className="text-app-primary-ink" />
                        {evt.location}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ÉTAPE 2 : CHOIX DU RÔLE */}
        {step === 'role' && (
          <section className="space-y-4 court:space-y-2.5">
            <div className="text-center space-y-1.5">
              <div className="sm:hidden court:hidden clavier:hidden flex justify-center">
                <Badge tone="primary">
                  <Calendar size={12} aria-hidden="true" />
                  <span>{selectedEvent.name}</span>
                </Badge>
              </div>
              <h2 className="font-display font-bold text-lg sm:text-xl court:text-base text-balance">
                Quel est votre rôle aujourd'hui{'\u00A0'}?
              </h2>
              <p className="text-xs sm:text-sm text-app-text-muted max-sm:hidden court:hidden">
                L'interface et les boutons de l'en-tête s'adapteront automatiquement à votre tâche.
              </p>
            </div>
            {/* Tuiles carrées 1:1 avec icône agrandie et titre centré en casse phrase */}
            <div
              className={`grid grid-cols-2 gap-3.5 sm:gap-4 max-w-sm sm:max-w-lg lg:max-w-4xl mx-auto w-full ${
                roleOptions.length > 4 ? 'lg:grid-cols-5 court:grid-cols-5' : 'lg:grid-cols-4 court:grid-cols-4'
              } court:max-w-2xl court:gap-3`}
            >
              {roleOptions.map(({ role, description, icon: Icon }) => (
                <RoleTileButton
                  key={role}
                  label={WORK_ROLE_LABELS[role]}
                  description={description}
                  icon={Icon}
                  onClick={() => handleChooseRole(role)}
                />
              ))}
            </div>
          </section>
        )}

        {/* ÉTAPE 3A : FICHE RÉPARATEUR (Nom/surnom + Table + Capacités techniques) */}
        {step === 'volunteer' && pendingRole === 'reparateur' && (
          <section className="relative surface-card p-5 sm:p-6 rounded-2xl space-y-5">
            {holidayEnabled && <HolidaySnowCap variant="medium" />}
            <div>
              <span className="text-xs font-semibold text-app-primary-ink block">
                Profil Animateur Réparateur
              </span>
              <h2 className="font-display font-bold text-xl text-app-text">
                Votre nom et vos capacités techniques
              </h2>
            </div>

            {technicians.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-app-text-muted">Profils déjà enregistrés</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {technicians.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handlePickExistingTech(t)}
                      className="min-h-14 p-3.5 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <span className="font-bold text-sm text-app-text block">{t.name}</span>
                        <span className="text-micro text-app-text-muted">
                          {t.tableNumber ? `Table ${t.tableNumber} • ` : ''}
                          {[...t.specialties, ...(t.softwareSpecialties || [])].join(', ') || 'Polyvalent'}
                        </span>
                      </div>
                      <Check size={16} className="text-app-primary-ink shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleCreateTech} className="space-y-4 pt-3 border-t border-app-card-border">
              <p className="text-xs font-semibold text-app-primary-ink">Ou entrer rapidement votre nom et capacités</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mob-tech-name" className="text-xs font-semibold text-app-text block mb-1">
                    Nom, prénom ou surnom *
                  </label>
                  <input
                    id="mob-tech-name"
                    type="text"
                    required
                    value={volunteerDisplayName}
                    onChange={(e) => setVolunteerDisplayName(e.target.value)}
                    placeholder="Ex. Gabriel Roy ou Gab"
                    className="w-full min-h-11 px-3 py-2 rounded-xl bg-app-input border border-app-input-border text-sm text-app-text"
                  />
                </div>
                <div>
                  <label htmlFor="mob-tech-table" className="text-xs font-semibold text-app-text block mb-1">
                    Table assignée
                  </label>
                  <select
                    id="mob-tech-table"
                    value={techTable}
                    onChange={(e) => setTechTable(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 rounded-xl bg-app-input border border-app-input-border text-sm text-app-text cursor-pointer"
                  >
                    <option value="">Mobile / Pas de table</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>
                        Table {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-app-text block">Spécialités matérielles</span>
                <div className="flex flex-wrap gap-2">
                  {['laptop', 'pc_tour', 'cellulaire', 'tablette', 'autre'].map((spec) => {
                    const active = techSpecs.includes(spec);
                    return (
                      <Button
                        key={spec}
                        variant={active ? 'primary' : 'subtle'}
                        size="md"
                        onClick={() =>
                          setTechSpecs(active ? techSpecs.filter((s) => s !== spec) : [...techSpecs, spec])
                        }
                      >
                        {spec.replace('_', ' ')}
                      </Button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-app-text block">Spécialités logicielles / OS</span>
                <div className="flex flex-wrap gap-2">
                  {['windows', 'mac', 'linux', 'android_ios'].map((spec) => {
                    const active = techSoftwareSpecs.includes(spec);
                    return (
                      <Button
                        key={spec}
                        variant={active ? 'primary' : 'subtle'}
                        size="md"
                        onClick={() =>
                          setTechSoftwareSpecs(
                            active ? techSoftwareSpecs.filter((s) => s !== spec) : [...techSoftwareSpecs, spec]
                          )
                        }
                      >
                        {spec.replace('_', '/')}
                      </Button>
                    );
                  })}
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" data-primary-action className="w-full">
                <Plus size={16} />
                <span>Démarrer en tant que Réparateur</span>
              </Button>
            </form>
          </section>
        )}

        {/* ÉTAPE 3B : IDENTIFICATION RAPIDE BÉNÉVOLE (1 seul champ Nom, Surnom) */}
        {step === 'volunteer' && pendingRole !== 'reparateur' && (
          <section className="relative max-w-lg w-full mx-auto surface-card p-4 sm:p-6 court:p-3 clavier:p-3 rounded-2xl space-y-4 court:space-y-2 clavier:space-y-2">
            {holidayEnabled && <HolidaySnowCap variant="medium" />}
            <div>
              <div className="sm:hidden court:hidden clavier:hidden mb-2 flex flex-wrap items-center gap-1.5">
                <Badge tone="primary">
                  <Calendar size={12} aria-hidden="true" />
                  <span>{selectedEvent.name}</span>
                </Badge>
              </div>
              <span className="text-xs font-semibold text-app-primary-ink block court:hidden clavier:hidden">
                Identification rapide • {WORK_ROLE_LABELS[pendingRole]}
              </span>
              <h2 className="font-display font-bold text-lg sm:text-xl court:text-base clavier:text-base text-app-text text-balance">
                On vous appelle comment{'\u00A0'}?
              </h2>
            </div>

            {/* Clavier ouvert en paysage ou portrait réduit : garder le champ et le bouton visibles ensemble */}
            <form
              onSubmit={handleQuickVolunteerSubmit}
              className="space-y-4 court:space-y-0 clavier:space-y-2.5 court:flex court:items-end court:gap-2"
              noValidate
            >
              <div className="court:flex-1 court:min-w-0">
                <label
                  htmlFor="mob-vol-displayName"
                  className="text-xs font-semibold text-app-text block mb-1"
                >
                  Nom, Surnom *
                </label>
                <input
                  id="mob-vol-displayName"
                  type="text"
                  autoComplete="name"
                  autoFocus
                  value={volunteerDisplayName}
                  onChange={(e) => {
                    setVolunteerDisplayName(e.target.value);
                    setNameError('');
                  }}
                  placeholder="Ex. Marc ou Julie Martin"
                  maxLength={100}
                  className="w-full min-h-12 court:min-h-10 clavier:min-h-10 px-4 py-2 rounded-xl bg-app-input border border-app-input-border text-base text-app-text focus:outline-none focus:border-app-primary-ink"
                />
                {nameError && (
                  <p role="alert" className="text-xs font-bold text-danger mt-1">
                    {nameError}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                data-primary-action
                aria-label={getVolunteerSubmitLabel(pendingRole)}
                className="w-full court:w-auto court:shrink-0 min-h-12 court:min-h-10 clavier:min-h-10 text-center leading-snug"
              >
                <span className="court:hidden clavier:hidden text-balance leading-snug" aria-hidden="true">
                  {getVolunteerSubmitLabel(pendingRole)}
                </span>
                <span className="hidden court:inline clavier:inline" aria-hidden="true">
                  Confirmer
                </span>
              </Button>
            </form>
          </section>
        )}
      </ScrollZone>

      <PinDialog
        isOpen={showAdminPin}
        pinLock={getEffectivePinLock(selectedEvent)}
        eventId={selectedEvent?.id}
        onClose={() => setShowAdminPin(false)}
        onUnlocked={() => {
          setShowAdminPin(false);
          setPendingRole('admin');
          setNameError('');
          setStep('volunteer');
        }}
      />
    </div>
  );
}
