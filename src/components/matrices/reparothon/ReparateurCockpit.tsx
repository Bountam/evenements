import React, { useEffect, useState } from 'react';
import {
  Wrench,
  BookOpen,
  HandHeart,
  Megaphone,
  Check,
  CheckCircle,
  ArrowRight,
  ArrowLeft,
  Plus,
  Star,
  Timer,
  Zap,
  Stethoscope,
  Undo2,
  Users
} from 'lucide-react';
import type { EventSettings, FollowUpType, RepairTicket, Technician, TicketStatus, TriageDetails } from '../../../types';
import { networkManager } from '../../../network';
import {
  FOLLOW_UP_LABELS,
  REPAIR_ACTIONS_CATALOG,
  REPLACEMENT_PARTS_OPTIONS,
  bumpRemainingParticipantTicketsToEnd,
  getLexiconEntriesForSymptoms
} from '../../../utils/repairLexicon';
import { confirmDialog } from '../../shared/ConfirmDialog';
import EmptyState from '../../shared/EmptyState';
import Modal from '../../shared/Modal';
import ScrollZone from '../../shared/ScrollZone';
import TabSwitcher from '../../shared/TabSwitcher';
import { showToast } from '../../shared/Toast';
import DiagnosticDecisionTree from './DiagnosticDecisionTree';
import IfixitGuidesPanel from './IfixitGuidesPanel';

interface ReparateurCockpitProps {
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  preselectedTechId?: string;
  onReload: () => Promise<void>;
  onCelebrate: (payload: { visitorName: string; objectName: string; techName: string; weightKg: number }) => void;
}

export default function ReparateurCockpit({
  event,
  tickets,
  technicians,
  preselectedTechId,
  onReload,
  onCelebrate
}: ReparateurCockpitProps) {
  const storageKey = `insertech_active_tech_${event.id}`;
  const [selectedTechId, setSelectedTechId] = useState<string>(
    () => preselectedTechId || localStorage.getItem(storageKey) || ''
  );

  useEffect(() => {
    if (preselectedTechId && technicians.some((t) => t.id === preselectedTechId)) {
      setSelectedTechId(preselectedTechId);
    }
  }, [preselectedTechId, technicians]);

  const [activeTicketId, setActiveTicketId] = useState<string>('');
  const [showLexicon, setShowLexicon] = useState(false);
  const [showReportWizard, setShowReportWizard] = useState(false);
  const [guideFocusKeyword, setGuideFocusKeyword] = useState<string | null>(null);
  // Vue allégée par défaut sur Guides, avec Diagnostic pas à pas optionnel
  const [ticketPane, setTicketPane] = useState<'ticket-guides' | 'ticket-diagnostic'>('ticket-guides');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Création rapide de profil si besoin
  const [newName, setNewName] = useState('');
  const [newTable, setNewTable] = useState('');
  const [newSpecs, setNewSpecs] = useState<string[]>(['laptop']);

  // Rapport final en 3 écrans (1 question à la fois)
  const [reportSubStep, setReportSubStep] = useState<1 | 2 | 3>(1);
  const [reportStatus, setReportStatus] = useState<TicketStatus>('repare');
  const [reportActions, setReportActions] = useState<string[]>([]);
  const [reportNote, setReportNote] = useState('');
  const [followUpType, setFollowUpType] = useState<FollowUpType>('aucune');
  const [followUpPart, setFollowUpPart] = useState<string>(REPLACEMENT_PARTS_OPTIONS[0]);
  const [followUpDetail, setFollowUpDetail] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedTechId) localStorage.setItem(storageKey, selectedTechId);
  }, [selectedTechId, storageKey]);

  const activeTech = technicians.find((t) => t.id === selectedTechId) || null;
  const myActiveTickets = activeTech
    ? tickets.filter((t) => t.assignedTechId === activeTech.id && ['assigne', 'en_cours'].includes(t.status))
    : [];

  const activeTicket =
    myActiveTickets.find((t) => t.id === activeTicketId) || myActiveTickets[0] || null;

  useEffect(() => {
    setShowReportWizard(false);
    setReportSubStep(1);
    setGuideFocusKeyword(null);
    setTicketPane('ticket-guides');
  }, [activeTicket?.id]);

  const isCompatible = (t: RepairTicket, tech: Technician) => {
    if (tech.specialties.includes(t.objectCategory)) return true;
    const diag = `${t.initialDiagnosis || ''} ${(t.extraData?.symptoms || []).join(' ')}`.toLowerCase();
    return Boolean(tech.softwareSpecialties?.some((s) => diag.includes(s.toLowerCase())));
  };

  const isSecondaryBlocked = (t: RepairTicket) => {
    const idx = Number(t.extraData?.deviceIndex ?? 1);
    if (idx <= 1) return false;
    const batch = typeof t.extraData?.batchId === 'string' ? t.extraData.batchId : '';
    const vName = t.visitorName.trim().toLowerCase();
    return tickets.some((other) => {
      if (other.id === t.id) return false;
      if (!['en_attente', 'assigne', 'en_cours'].includes(other.status)) return false;
      const otherIdx = Number(other.extraData?.deviceIndex ?? 1);
      if (otherIdx >= idx) return false;
      const oBatch = typeof other.extraData?.batchId === 'string' ? other.extraData.batchId : '';
      if (batch && oBatch) return oBatch === batch;
      return vName !== '' && other.visitorName.trim().toLowerCase() === vName;
    });
  };

  // Premier arrivé, premier servi (après priorité Admin) ; un 2e appareil passe après la 1re réparation
  const waitingTickets = tickets
    .filter((t) => t.status === 'en_attente')
    .sort((a, b) => {
      const pA = a.extraData?.priority ? 1 : 0;
      const pB = b.extraData?.priority ? 1 : 0;
      if (pA !== pB) return pB - pA;
      const secA = isSecondaryBlocked(a) ? 1 : 0;
      const secB = isSecondaryBlocked(b) ? 1 : 0;
      if (secA !== secB) return secA - secB;
      return (a.extraData?.queueOrderAt ?? a.createdAt) - (b.extraData?.queueOrderAt ?? b.createdAt);
    });

  const waitingPeopleCount = new Set(
    waitingTickets.map((t) =>
      typeof t.extraData?.batchId === 'string' && t.extraData.batchId.trim()
        ? t.extraData.batchId.trim()
        : t.visitorName.trim().toLowerCase() || t.id
    )
  ).size;
  const maxWaitMinutes =
    waitingTickets.length > 0
      ? Math.max(...waitingTickets.map((t) => Math.max(0, Math.round((nowMs - t.createdAt) / 60000))))
      : 0;

  const handleQuickCreateTech = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const tech: Technician = {
      id: 'tech-' + Math.random().toString(36).substring(2, 10),
      eventId: event.id,
      name: newName.trim(),
      specialties: newSpecs.length > 0 ? newSpecs : ['laptop'],
      softwareSpecialties: ['linux', 'windows'],
      status: 'libre',
      currentTicketId: null,
      tableNumber: newTable ? Number(newTable) : null,
      createdAt: Date.now()
    };
    await networkManager.writeToDatabase('technicians', 'put', tech);
    setSelectedTechId(tech.id);
    setNewName('');
    setNewTable('');
    await onReload();
  };

  const handleTakeTicket = async (t: RepairTicket) => {
    if (!activeTech) return;
    const now = Date.now();
    const updated: RepairTicket = {
      ...t,
      status: 'en_cours',
      assignedTechId: activeTech.id,
      assignedTechName: activeTech.name,
      updatedAt: now,
      extraData: {
        ...t.extraData,
        assignedAt: now,
        serviceStartedAt: now,
        tableNumber: activeTech.tableNumber ?? null,
        repairStage: 'diagnostic'
      }
    };
    await networkManager.writeToDatabase('tickets', 'put', updated);
    await networkManager.writeToDatabase('technicians', 'put', {
      ...activeTech,
      status: 'occupe',
      currentTicketId: updated.id
    });
    setActiveTicketId(updated.id);
    setShowReportWizard(false);
    setReportSubStep(1);
    setReportActions([]);
    setReportNote('');
    setFollowUpType('aucune');
    await onReload();
  };

  const toggleDiagnosticCheck = async (checkId: string) => {
    if (!activeTicket) return;
    const current = Array.isArray(activeTicket.extraData?.diagnosticChecks)
      ? activeTicket.extraData.diagnosticChecks
      : [];
    const next = current.includes(checkId)
      ? current.filter((id: string) => id !== checkId)
      : [...current, checkId];
    await networkManager.writeToDatabase('tickets', 'put', {
      ...activeTicket,
      updatedAt: Date.now(),
      extraData: { ...activeTicket.extraData, diagnosticChecks: next }
    });
    await onReload();
  };

  const handleCallTable = async () => {
    if (!activeTicket || !activeTech) return;
    await networkManager.writeToDatabase('tickets', 'put', {
      ...activeTicket,
      updatedAt: Date.now(),
      extraData: {
        ...activeTicket.extraData,
        tableCallAt: Date.now(),
        tableNumber: activeTech.tableNumber ?? activeTicket.extraData?.tableNumber ?? null
      }
    });
    showToast('Appel envoyé sur l’Écran Public et aux Assistants.', 'success');
    await onReload();
  };

  const handleRequestHelp = async () => {
    if (!activeTicket) return;
    await networkManager.writeToDatabase('tickets', 'put', {
      ...activeTicket,
      updatedAt: Date.now(),
      extraData: {
        ...activeTicket.extraData,
        helpRequest: {
          active: true,
          reason: "Besoin d'un outil, d'une pièce ou d'un 2e avis",
          requestedAt: Date.now()
        }
      }
    });
    showToast('Demande envoyée aux Animateurs Assistants !', 'info');
    await onReload();
  };

  const handleReleaseTicket = async () => {
    if (!activeTicket || !activeTech) return;
    const confirmed = await confirmDialog({
      title: 'Remettre cet appareil en file ?',
      message: `L'appareil « ${activeTicket.objectName} » de ${activeTicket.visitorName} retournera en file d'attente sans perdre sa position.`,
      confirmLabel: 'Remettre en file',
      cancelLabel: 'Annuler',
      tone: 'destructive'
    });
    if (!confirmed) return;

    const updated: RepairTicket = {
      ...activeTicket,
      status: 'en_attente',
      assignedTechId: null,
      assignedTechName: null,
      updatedAt: Date.now(),
      extraData: {
        ...activeTicket.extraData,
        assignedAt: null,
        serviceStartedAt: null,
        tableNumber: null,
        tableCallAt: null,
        companionInstalledAt: null,
        helpRequest: null,
        repairStage: 'attente'
      }
    };
    await networkManager.writeToDatabase('tickets', 'put', updated);
    const remaining = myActiveTickets.filter((t) => t.id !== activeTicket.id);
    await networkManager.writeToDatabase('technicians', 'put', {
      ...activeTech,
      status: remaining.length > 0 ? 'occupe' : 'libre',
      currentTicketId: remaining[0]?.id ?? null
    });
    showToast('Appareil remis en file d’attente.', 'info');
    setActiveTicketId(remaining[0]?.id ?? '');
    setShowReportWizard(false);
    setReportSubStep(1);
    await onReload();
  };

  const persistTicketCompletion = async (
    statusToSave: TicketStatus,
    followUpToSave: FollowUpType,
    toastLabel: string
  ) => {
    if (!activeTicket || !activeTech) return;
    const now = Date.now();
    const updated: RepairTicket = {
      ...activeTicket,
      status: statusToSave,
      resultRemarks: reportNote.trim(),
      updatedAt: now,
      extraData: {
        ...activeTicket.extraData,
        completedAt: now,
        repairStage: 'rapport',
        actionsPerformed: reportActions,
        followUpType: followUpToSave,
        followUpPart: followUpToSave === 'piece_rechange' ? followUpPart : '',
        followUpDetail: followUpToSave === 'boutique_insertech' ? followUpDetail : '',
        helpRequest: activeTicket.extraData?.helpRequest
          ? { ...activeTicket.extraData.helpRequest, active: false }
          : null
      }
    };
    await networkManager.writeToDatabase('tickets', 'put', updated);
    await bumpRemainingParticipantTicketsToEnd(
      tickets,
      updated,
      networkManager.writeToDatabase.bind(networkManager),
      now
    );
    const remaining = myActiveTickets.filter((t) => t.id !== activeTicket.id);
    await networkManager.writeToDatabase('technicians', 'put', {
      ...activeTech,
      status: remaining.length > 0 ? 'occupe' : 'libre',
      currentTicketId: remaining[0]?.id ?? null
    });
    if (statusToSave === 'repare') {
      onCelebrate({
        visitorName: activeTicket.visitorName,
        objectName: activeTicket.objectName,
        techName: activeTech.name,
        weightKg: activeTicket.weightKg || 1.5
      });
    }
    showToast(toastLabel, 'success');
    setActiveTicketId('');
    setShowReportWizard(false);
    setReportSubStep(1);
    await onReload();
  };

  const handleSaveFinalReport = async () => {
    await persistTicketCompletion(reportStatus, followUpType, 'Rapport de réparation enregistré !');
  };

  const handleQuickValidate = async () => {
    await persistTicketCompletion('repare', 'aucune', 'Appareil validé comme réparé !');
  };

  if (!activeTech) {
    return (
      <div className="w-full h-full min-h-0 flex flex-col">
        <ScrollZone className="flex-1 pr-1">
          <div className="max-w-3xl mx-auto bg-app-card border border-app-card-border p-5 sm:p-6 rounded-3xl shadow-lg space-y-5">
        <h3 className="text-lg font-display font-bold uppercase text-app-text flex items-center gap-2">
          <Wrench size={20} className="text-app-primary-ink" aria-hidden="true" />
          <span>Qui êtes-vous aujourd'hui ?</span>
        </h3>
        {technicians.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {technicians.map((tech) => (
              <button
                key={tech.id}
                type="button"
                onClick={() => setSelectedTechId(tech.id)}
                className="min-h-16 p-4 rounded-2xl bg-app-input border-2 border-app-card-border hover:border-primary text-left cursor-pointer transition-colors"
              >
                <span className="font-display font-bold text-base text-app-text uppercase block">{tech.name}</span>
                <span className="text-xs text-app-text-muted">
                  {tech.tableNumber ? `Table ${tech.tableNumber}` : 'Sans table'} • {tech.specialties.join(', ')}
                </span>
              </button>
            ))}
          </div>
        )}
        <form onSubmit={handleQuickCreateTech} className="pt-4 border-t border-app-card-border space-y-3">
          <span className="text-xs font-display font-bold uppercase text-app-text-muted block">
            Ou créer mon poste rapidement :
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              placeholder="Votre prénom"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="bg-app-input border border-app-input-border rounded-xl px-3 py-2.5 min-h-11 text-sm text-app-text"
            />
            <input
              type="number"
              placeholder="N° Table (ex. 3)"
              value={newTable}
              onChange={(e) => setNewTable(e.target.value)}
              className="bg-app-input border border-app-input-border rounded-xl px-3 py-2.5 min-h-11 text-sm text-app-text"
            />
            <button
              type="submit"
              className="min-h-11 px-4 py-2 rounded-xl bg-primary text-secondary font-display font-black uppercase text-xs cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Rejoindre</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['laptop', 'pc_tour', 'cellulaire', 'tablette', 'autre'].map((spec) => {
              const active = newSpecs.includes(spec);
              return (
                <button
                  key={spec}
                  type="button"
                  onClick={() =>
                    setNewSpecs((prev) => (prev.includes(spec) ? prev.filter((s) => s !== spec) : [...prev, spec]))
                  }
                  className={`min-h-9 px-3 py-1 rounded-full text-xs font-bold uppercase cursor-pointer ${
                    active ? 'bg-primary text-secondary' : 'bg-app-input text-app-text-muted border border-app-card-border'
                  }`}
                >
                  {spec.replace('_', ' ')}
                </button>
              );
            })}
          </div>
        </form>
          </div>
        </ScrollZone>
      </div>
    );
  }

  // File d'attente intelligente si aucun appareil actif
  if (!activeTicket) {
    return (
      <div className="w-full max-w-4xl mx-auto h-full min-h-0 flex flex-col gap-3 court:gap-2">
        <div className="shrink-0 bg-app-card border border-app-card-border p-3 sm:p-4 court:p-2 rounded-2xl flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-sm font-display font-bold uppercase text-app-text">
              {activeTech.name} {activeTech.tableNumber ? `• Table ${activeTech.tableNumber}` : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Numéro de table du réparateur"
              value={activeTech.tableNumber ?? ''}
              onChange={async (e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                await networkManager.writeToDatabase('technicians', 'put', { ...activeTech, tableNumber: val });
                await onReload();
                showToast(val ? `Table ${val} sélectionnée` : 'Mode mobile sélectionné', 'success');
              }}
              className="min-h-11 px-3 py-1.5 rounded-xl bg-app-input border border-app-card-border text-xs font-bold text-app-text cursor-pointer"
            >
              <option value="">Mobile</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  Table {n}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSelectedTechId('')}
              className="min-h-11 px-3 py-1.5 rounded-xl bg-app-input border border-app-card-border text-xs font-bold text-app-text-muted cursor-pointer"
            >
              <span className="sm:hidden">Profil</span>
              <span className="max-sm:hidden">Changer de profil</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 bg-app-card border border-app-card-border p-3 sm:p-5 court:p-2 rounded-3xl shadow-lg flex flex-col gap-3 court:gap-2">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-display font-bold uppercase text-app-text flex items-center gap-2">
              <Users size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span>
                File d&apos;attente : {waitingPeopleCount} {waitingPeopleCount > 1 ? 'personnes' : 'personne'}
                {waitingTickets.length !== waitingPeopleCount ? ` (${waitingTickets.length} appareils)` : ''}
              </span>
            </h3>
            {waitingPeopleCount > 0 && (
              <span className="text-micro px-2.5 py-0.5 rounded-full bg-app-input border border-app-card-border font-mono font-bold text-app-text-muted">
                Attente max : {maxWaitMinutes} min
              </span>
            )}
          </div>
          {waitingTickets.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="Aucun appareil en attente"
              description="Les prochains appareils enregistrés à l’accueil apparaîtront automatiquement ici."
              className="py-5"
            />
          ) : (
            <ScrollZone aria-label="Appareils en attente" className="flex-1 space-y-3 court:space-y-2">
              {waitingTickets.map((t, index) => {
                const compat = isCompatible(t, activeTech);
                const waitMin = Math.max(0, Math.round((nowMs - t.createdAt) / 60000));
                return (
                  <div
                    key={t.id}
                    data-testid="appareil-en-attente"
                    className={`p-3 sm:p-4 court:p-2 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 court:gap-2 ${
                      compat ? 'bg-app-primary-soft border-primary/50' : 'bg-app-input border-app-card-border'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {compat && (
                          <span className="text-micro bg-primary text-secondary px-2.5 py-0.5 rounded-full font-display font-black uppercase inline-flex items-center gap-1">
                            <Star size={11} aria-hidden="true" />
                            <span>Recommandé pour toi</span>
                          </span>
                        )}
                        <h4 className="font-display font-bold text-base text-app-text uppercase">{t.objectName}</h4>
                        <span className="text-micro bg-app-card border border-app-card-border px-2 py-0.5 rounded font-mono text-app-text-muted">
                          Attente : {waitMin} min
                        </span>
                      </div>
                      <p className="text-xs text-app-text-muted line-clamp-2">
                        Participant : <strong className="text-app-text">{t.visitorName}</strong> • {t.initialDiagnosis}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTakeTicket(t)}
                      data-primary-action={index === 0 ? true : undefined}
                      className="min-h-12 sm:min-h-14 court:min-h-11 px-6 py-2.5 rounded-2xl bg-primary text-secondary font-display font-black uppercase text-sm cursor-pointer flex items-center justify-center gap-2 shrink-0"
                    >
                      <span>Prendre cet appareil</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </ScrollZone>
          )}
        </div>
        <p className="shrink-0 text-center text-xs text-app-text-muted max-sm:hidden court:hidden">
          Un visiteur souhaite devenir bénévole ? Orientez-le vers <strong className="text-app-text">l'Accueil</strong>, un <strong className="text-app-text">Assistant</strong> ou un <strong className="text-app-text">Administrateur</strong>.
        </p>
      </div>
    );
  }

  const lexiconEntries = getLexiconEntriesForSymptoms(activeTicket.extraData?.symptoms || []);
  const diagnosticChecks: string[] = Array.isArray(activeTicket.extraData?.diagnosticChecks)
    ? activeTicket.extraData.diagnosticChecks
    : [];
  const serviceStartMs = activeTicket.extraData?.serviceStartedAt || activeTicket.updatedAt || activeTicket.createdAt;
  const elapsedMinutes = Math.max(0, Math.round((nowMs - serviceStartMs) / 60000));

  return (
    // Cellulaire en paysage : fiche, onglets et clôture à gauche ; zone centrale unique (Guides par défaut ou Diagnostic)
    <div className="w-full max-w-4xl mx-auto h-full min-h-0 flex flex-col gap-2.5 court:max-w-none court:grid court:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] court:grid-rows-[auto_auto_minmax(0,1fr)] court:gap-2">
      {/* Multi-appareils assignés par God Mode */}
      {myActiveTickets.length > 1 && (
        <ScrollZone horizontal aria-label="Mes appareils" className="shrink-0 flex gap-2 court:col-start-1">
          {myActiveTickets.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTicketId(t.id)}
              className={`shrink-0 min-h-11 px-4 py-2 rounded-xl font-display font-bold uppercase text-xs cursor-pointer border-2 ${
                t.id === activeTicket.id
                  ? 'bg-primary text-secondary border-primary'
                  : 'bg-app-card text-app-text border-app-card-border'
              }`}
            >
              Appareil #{idx + 1} : {t.objectName}
            </button>
          ))}
        </ScrollZone>
      )}

      {/* FICHE TECHNIQUE PERMANENTE TOUJOURS VISIBLE DÈS LE DÉPART */}
      <section
        aria-label="Fiche technique de l'appareil"
        className="shrink-0 court:col-start-1 bg-app-card border border-app-card-border p-3 sm:p-4 court:p-2 rounded-3xl shadow-lg space-y-2.5 court:space-y-1.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5 court:gap-1.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-micro uppercase font-black text-app-primary-ink">
                {activeTech.name} {activeTech.tableNumber ? `• Table ${activeTech.tableNumber}` : ''}
              </span>
              <span
                className={`text-micro px-2 py-0.5 rounded-full font-mono font-bold inline-flex items-center gap-1 border ${
                  elapsedMinutes > 45
                    ? 'bg-danger/15 border-danger/40 text-danger'
                    : elapsedMinutes >= 30
                      ? 'bg-warning/15 border-warning/40 text-warning'
                      : 'bg-success/15 border-success/40 text-success'
                }`}
              >
                <Timer size={11} aria-hidden="true" />
                <span>{elapsedMinutes} min</span>
              </span>
              <span
                data-testid="pastille-file-attente"
                className={`text-micro px-2 py-0.5 rounded-full font-mono font-bold inline-flex items-center gap-1 border ${
                  waitingPeopleCount >= 6 || maxWaitMinutes >= 45
                    ? 'bg-danger/15 border-danger/40 text-danger'
                    : waitingPeopleCount >= 3 || maxWaitMinutes >= 30
                      ? 'bg-warning/15 border-warning/40 text-warning'
                      : 'bg-app-input border-app-card-border text-app-text-muted'
                }`}
              >
                <Users size={11} aria-hidden="true" />
                <span>
                  {waitingPeopleCount === 0
                    ? '0 en file'
                    : `${waitingPeopleCount} ${waitingPeopleCount > 1 ? 'personnes' : 'personne'} en file • attente max ${maxWaitMinutes} min`}
                </span>
              </span>
            </div>
            <h3 className="text-lg sm:text-xl court:text-base font-display font-black uppercase text-app-text">
              {activeTicket.objectName}
            </h3>
            <p className="text-xs sm:text-sm text-app-text">
              Participant : <strong>{activeTicket.visitorName}</strong>
              {activeTicket.extraData?.contact?.pronouns ? ` (${activeTicket.extraData.contact.pronouns})` : ''}
              <span className="uppercase font-semibold text-app-text-muted court:hidden">
                {' · '}
                {activeTicket.objectCategory.replace('_', ' ')} · {activeTicket.operatingSystem}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleCallTable}
              aria-label={`Appeler Table ${activeTech.tableNumber || '?'}`}
              className="min-h-10 px-2.5 py-1.5 rounded-xl bg-app-primary-soft border border-primary text-app-primary-ink font-display font-black uppercase text-micro cursor-pointer inline-flex items-center gap-1"
            >
              <Megaphone size={14} aria-hidden="true" />
              <span className="max-sm:sr-only court:sr-only">Appeler Table {activeTech.tableNumber || '?'}</span>
            </button>
            <button
              type="button"
              onClick={handleRequestHelp}
              aria-label="Assistant"
              className="min-h-10 px-2.5 py-1.5 rounded-xl bg-warning/15 border border-warning/40 text-warning font-display font-bold uppercase text-micro cursor-pointer inline-flex items-center gap-1"
            >
              <HandHeart size={14} aria-hidden="true" />
              <span className="max-sm:sr-only court:sr-only">Assistant</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLexicon(true)}
              aria-label="Lexique"
              className="min-h-10 px-2.5 py-1.5 rounded-xl bg-app-input border border-app-card-border text-app-text font-display font-bold uppercase text-micro cursor-pointer inline-flex items-center gap-1"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span className="max-sm:sr-only court:sr-only">Lexique</span>
            </button>
            <button
              type="button"
              onClick={handleReleaseTicket}
              data-testid="btn-remettre-en-file"
              aria-label="Remettre en file"
              title="Erreur d'assignation : remettre cet appareil en file d'attente"
              className="min-h-10 px-2.5 py-1.5 rounded-xl bg-danger/10 border border-danger/40 text-danger font-display font-bold uppercase text-micro cursor-pointer inline-flex items-center gap-1"
            >
              <Undo2 size={14} aria-hidden="true" />
              <span className="max-sm:sr-only court:sr-only">Remettre en file</span>
            </button>
          </div>
        </div>

        <div className="p-3 court:p-2 rounded-2xl bg-app-input border border-app-card-border">
          <span className="text-micro uppercase font-black text-app-text-muted block court:hidden">Symptôme noté à l'accueil</span>
          <p className="text-sm font-semibold text-app-text mt-0.5 line-clamp-2" title={activeTicket.initialDiagnosis || undefined}>
            {activeTicket.initialDiagnosis || 'Aucun symptôme précisé.'}
          </p>
          {(() => {
            const triage = activeTicket.extraData?.triage as TriageDetails | undefined;
            if (!triage) return null;
            const needsBackupWarning =
              !triage.hasBackup &&
              (triage.domain === 'logiciel' ||
                triage.symptomIds?.some((s) => /linux|demarrage|compte|stockage|lent/i.test(s)));
            const hasBadges =
              Boolean(triage.liquidOrDrop) ||
              Boolean(triage.powerState) ||
              Boolean(triage.hasCharger) ||
              Boolean(triage.hasBackup) ||
              needsBackupWarning ||
              (Array.isArray(triage.symptomDetails) && triage.symptomDetails.length > 0);
            if (!hasBadges) return null;
            return (
              <div
                aria-label="Indices de pré-triage"
                className="flex flex-wrap gap-1.5 mt-2 court:hidden"
              >
                {triage.liquidOrDrop && (
                  <span className="px-2 py-0.5 rounded-lg bg-danger/15 border border-danger/40 text-danger text-micro font-black uppercase">
                    Chute / Liquide signalé
                  </span>
                )}
                {triage.powerState === 'allume' && (
                  <span className="px-2 py-0.5 rounded-lg bg-success/15 border border-success/40 text-success text-micro font-bold">
                    S&apos;allume
                  </span>
                )}
                {triage.powerState === 'ne_sallume_pas' && (
                  <span className="px-2 py-0.5 rounded-lg bg-danger/15 border border-danger/40 text-danger text-micro font-bold">
                    Ne s&apos;allume pas
                  </span>
                )}
                {triage.powerState === 'intermittent' && (
                  <span className="px-2 py-0.5 rounded-lg bg-warning/15 border border-warning/40 text-warning text-micro font-bold">
                    Allumage intermittent
                  </span>
                )}
                {triage.hasCharger && (
                  <span className="px-2 py-0.5 rounded-lg bg-app-card border border-app-card-border text-app-text text-micro font-bold">
                    Chargeur présent
                  </span>
                )}
                {triage.hasBackup && (
                  <span className="px-2 py-0.5 rounded-lg bg-success/15 border border-success/40 text-success text-micro font-bold">
                    Sauvegarde faite
                  </span>
                )}
                {needsBackupWarning && (
                  <span className="px-2 py-0.5 rounded-lg bg-warning/15 border border-warning/40 text-warning text-micro font-bold">
                    Sauvegarde non confirmée
                  </span>
                )}
                {Array.isArray(triage.symptomDetails) &&
                  triage.symptomDetails.map((detail) => (
                    <span
                      key={detail}
                      className="px-2 py-0.5 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink text-micro font-bold"
                    >
                      {detail}
                    </span>
                  ))}
              </div>
            );
          })()}
        </div>
      </section>

      {!showReportWizard ? (
        <>
          {/* Zone centrale unique (sur toutes les tailles) : Guides par défaut + Diagnostic pas à pas optionnel */}
          <TabSwitcher
            tabs={[
              { id: 'ticket-guides', label: 'Guides', icon: BookOpen },
              { id: 'ticket-diagnostic', label: 'Diagnostic pas à pas', icon: Stethoscope }
            ]}
            currentTab={ticketPane}
            onTabChange={(id) => setTicketPane(id as typeof ticketPane)}
            ariaLabel="Guides ou diagnostic pas à pas"
            pillId="ticketPanePill"
            className="self-start court:col-start-1"
          />
          <div className="flex-1 min-h-0 flex court:col-start-2 court:row-start-1 court:row-span-3">
            {ticketPane === 'ticket-guides' ? (
              <ScrollZone
                id="panel-ticket-guides"
                role="tabpanel"
                aria-labelledby="tab-ticket-guides"
                className="flex-1"
              >
                <IfixitGuidesPanel ticket={activeTicket} embedded focusKeyword={guideFocusKeyword} />
              </ScrollZone>
            ) : (
              <ScrollZone
                id="panel-ticket-diagnostic"
                role="tabpanel"
                aria-labelledby="tab-ticket-diagnostic"
                className="flex-1"
              >
                <DiagnosticDecisionTree
                  ticket={activeTicket}
                  checkedIds={diagnosticChecks}
                  onToggleCheck={toggleDiagnosticCheck}
                  onSelectGuideKeyword={(kw) => {
                    setGuideFocusKeyword(kw);
                    setTicketPane('ticket-guides');
                  }}
                  onSwitchToGuides={() => setTicketPane('ticket-guides')}
                />
              </ScrollZone>
            )}
          </div>

          {/* CLÔTURE : 1 seul bouton clair pour terminer la réparation */}
          <div className="shrink-0 flex justify-end court:col-start-1 court:self-end">
            <button
              type="button"
              onClick={() => {
                setReportSubStep(1);
                setShowReportWizard(true);
              }}
              data-primary-action
              aria-label="Terminer la réparation"
              className="w-full sm:w-auto min-h-12 sm:min-h-14 court:min-h-11 px-6 sm:px-8 py-2.5 rounded-2xl bg-primary text-secondary font-display font-black uppercase text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-2 shadow-lg"
            >
              <CheckCircle size={18} aria-hidden="true" />
              <span>Terminer la réparation</span>
            </button>
          </div>
        </>
      ) : (
        /* RAPPORT FINAL EN 3 QUESTIONS (1 À LA FOIS) + RACCOURCI VALIDER RAPIDEMENT */
        <ScrollZone kind="page" className="flex-1 court:col-span-2">
        <div className="bg-app-card border border-app-card-border p-4 sm:p-6 court:p-3 rounded-3xl shadow-lg space-y-5 court:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-micro uppercase font-black text-app-primary-ink" aria-live="polite">
              Rapport final • Question {reportSubStep} sur 3
            </span>
            <button
              type="button"
              onClick={() => setShowReportWizard(false)}
              className="min-h-9 px-3 py-1 rounded-xl bg-app-input border border-app-card-border text-xs font-display font-bold uppercase text-app-text-muted hover:text-app-text cursor-pointer inline-flex items-center gap-1"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Revenir à la fiche</span>
            </button>
          </div>

          {reportSubStep === 1 && (
            <div className="space-y-4">
              <h4 className="text-xl font-display font-bold uppercase text-app-text">Quel est le résultat ?</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: 'repare' as TicketStatus, label: 'Réparé !' },
                  { id: 'semi_repare' as TicketStatus, label: 'Réparable (pièce à commander)' },
                  { id: 'non_reparable' as TicketStatus, label: 'Irréparable' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setReportStatus(opt.id);
                      setReportSubStep(2);
                    }}
                    className={`min-h-20 p-4 rounded-2xl border-2 font-display font-black uppercase text-base cursor-pointer ${
                      reportStatus === opt.id
                        ? 'bg-primary text-secondary border-primary'
                        : 'bg-app-input text-app-text border-app-card-border hover:border-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-app-card-border flex justify-end">
                <button
                  type="button"
                  onClick={handleQuickValidate}
                  className="min-h-12 px-5 py-2.5 rounded-2xl bg-success/15 border-2 border-success/60 text-success font-display font-black uppercase text-xs sm:text-sm cursor-pointer inline-flex items-center gap-2"
                >
                  <Zap size={16} aria-hidden="true" />
                  <span>Valider rapidement</span>
                </button>
              </div>
            </div>
          )}

          {reportSubStep === 2 && (
            <div className="space-y-4">
              <div>
                <h4 className="text-xl font-display font-bold uppercase text-app-text">Actions réalisées</h4>
                <p className="text-xs text-app-text-muted mt-1">
                  Faire avec le participant • Si des fichiers temporaires ont été copiés sur un SSD de l’équipe, confirmez leur effacement.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {REPAIR_ACTIONS_CATALOG.map((act) => {
                  const selected = reportActions.includes(act);
                  return (
                    <button
                      key={act}
                      type="button"
                      onClick={() =>
                        setReportActions((prev) =>
                          prev.includes(act) ? prev.filter((a) => a !== act) : [...prev, act]
                        )
                      }
                      className={`min-h-12 px-4 py-2.5 rounded-2xl border-2 text-left text-xs font-bold cursor-pointer flex items-center justify-between ${
                        selected
                          ? 'bg-primary text-secondary border-primary'
                          : 'bg-app-input text-app-text border-app-card-border'
                      }`}
                    >
                      <span>{act}</span>
                      {selected && <Check size={16} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                placeholder="Note complémentaire (optionnel)"
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                className="w-full bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 min-h-11 text-sm text-app-text"
              />
              <div className="flex justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setReportSubStep(1)}
                  className="min-h-12 px-4 py-2 rounded-2xl bg-app-input border border-app-card-border text-app-text font-display font-bold uppercase text-xs cursor-pointer"
                >
                  Retour
                </button>
                <button
                  type="button"
                  onClick={() => setReportSubStep(3)}
                  className="min-h-14 px-6 py-3 rounded-2xl bg-primary text-secondary font-display font-black uppercase text-sm cursor-pointer flex items-center gap-2"
                >
                  <span>Continuer</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {reportSubStep === 3 && (
            <div className="space-y-4">
              <h4 className="text-xl font-display font-bold uppercase text-app-text">
                Suite proposée au participant
              </h4>
              {reportStatus === 'repare' && (
                <p className="text-xs text-app-primary-ink font-semibold">
                  Pensez à proposer une photo avec la pancarte « RÉPARÉ ! » (avec l’accord du participant).
                </p>
              )}
              {reportStatus === 'non_reparable' && (
                <p className="text-xs text-warning font-semibold">
                  Rappelez au participant qu’il repart avec son appareil (points de dépôt : recyclermeselectroniques.ca).
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['aucune', 'piece_rechange', 'boutique_insertech', 'recyclage'] as FollowUpType[]).map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setFollowUpType(ft)}
                    className={`min-h-16 p-4 rounded-2xl border-2 text-left font-display font-bold uppercase text-xs sm:text-sm cursor-pointer ${
                      followUpType === ft
                        ? 'bg-primary text-secondary border-primary'
                        : 'bg-app-input text-app-text border-app-card-border'
                    }`}
                  >
                    {FOLLOW_UP_LABELS[ft]}
                  </button>
                ))}
              </div>

              {followUpType === 'piece_rechange' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  {REPLACEMENT_PARTS_OPTIONS.map((part) => (
                    <button
                      key={part}
                      type="button"
                      onClick={() => setFollowUpPart(part)}
                      className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        followUpPart === part
                          ? 'bg-app-primary-soft text-app-primary-ink border-primary'
                          : 'bg-app-input text-app-text border-app-card-border'
                      }`}
                    >
                      {part}
                    </button>
                  ))}
                </div>
              )}

              {followUpType === 'boutique_insertech' && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {['Atelier réparation Insertech', 'Achat reconditionné garanti'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setFollowUpDetail(opt)}
                      className={`min-h-11 px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        followUpDetail === opt
                          ? 'bg-app-primary-soft text-app-primary-ink border-primary'
                          : 'bg-app-input text-app-text border-app-card-border'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReportSubStep(2)}
                  className="min-h-12 px-4 py-2 rounded-2xl bg-app-input border border-app-card-border text-app-text font-display font-bold uppercase text-xs cursor-pointer"
                >
                  Retour
                </button>
                <button
                  type="button"
                  onClick={handleSaveFinalReport}
                  className="min-h-14 px-8 py-3 rounded-2xl bg-primary text-secondary font-display font-black uppercase text-sm cursor-pointer flex items-center gap-2 shadow-xl"
                >
                  <CheckCircle size={18} aria-hidden="true" />
                  <span>Enregistrer le rapport</span>
                </button>
              </div>
            </div>
          )}
        </div>
        </ScrollZone>
      )}

      {/* Modale Lexique & Fiches hors-ligne */}
      <Modal isOpen={showLexicon} onClose={() => setShowLexicon(false)} title="Lexique & Fiches de réparation" icon={BookOpen}>
        <div className="space-y-4">
          {lexiconEntries.map((entry) => (
            <div key={entry.problemId} className="p-4 rounded-2xl bg-app-input border border-app-card-border space-y-2">
              <h4 className="font-display font-bold text-sm uppercase text-app-primary-ink">{entry.problemId}</h4>
              <p className="text-xs text-app-text">{entry.plainExplanation}</p>
              <p className="text-xs font-bold text-warning">Sécurité : {entry.safetyWarning}</p>
              <p className="text-xs text-app-text-muted">{entry.whenToReferShopOrPart}</p>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
