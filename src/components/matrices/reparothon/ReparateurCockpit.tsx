import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle,
  ChevronDown,
  HandHeart,
  KeyRound,
  Megaphone,
  Plus,
  Star,
  Stethoscope,
  Timer,
  Undo2,
  Users,
  Wrench,
  Zap
} from 'lucide-react';
import type {
  DiagnosticSavedResult,
  DiagnosticTrailEntry,
  EventSettings,
  FollowUpType,
  RepairBarrier,
  RepairTicket,
  Technician,
  TicketStatus,
  TriageDetails
} from '../../../types';
import { networkManager } from '../../../network';
import {
  DEVICE_AGE_BRACKETS,
  FOLLOW_UP_LABELS,
  REPAIR_ACTIONS_CATALOG,
  REPAIR_BARRIER_OPTIONS,
  REPLACEMENT_PARTS_OPTIONS,
  bumpRemainingParticipantTicketsToEnd
} from '../../../utils/repairLexicon';
import { GUIDES_LOCAUX } from '../../../data/guidesLocaux';
import { findBiosEntryForTicket } from '../../../data/boiteAOutils';
import { CO2E_AVOIDED_FACTORS_KG } from '../../../utils/impactReport';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import { confirmDialog } from '../../shared/ConfirmDialog';
import EmptyState from '../../shared/EmptyState';
import ScrollZone from '../../shared/ScrollZone';
import TabSwitcher from '../../shared/TabSwitcher';
import { showToast } from '../../shared/Toast';
import DiagnosticDecisionTree from './DiagnosticDecisionTree';
import IfixitGuidesPanel from './IfixitGuidesPanel';
import RepairToolboxPanel, { type ToolboxSubTab } from './RepairToolboxPanel';

interface ReparateurCockpitProps {
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  preselectedTechId?: string;
  onReload: () => Promise<void>;
  onCelebrate: (payload: {
    visitorName: string;
    objectName: string;
    techName: string;
    weightKg: number;
    co2Kg?: number;
  }) => void;
}

type CockpitTabId = 'ticket-diagnostic' | 'ticket-guides' | 'ticket-tools';

function defaultTabForTicket(ticket: RepairTicket | null): CockpitTabId {
  if (!ticket) return 'ticket-diagnostic';
  const hasSavedDiag = Boolean(ticket.extraData?.diagnosticResult);
  const hasConsultedGuides =
    Array.isArray(ticket.extraData?.consultedGuideIds) &&
    ticket.extraData.consultedGuideIds.length > 0;
  if (!hasSavedDiag && !hasConsultedGuides) {
    return 'ticket-diagnostic';
  }
  return 'ticket-guides';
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
  const [showReportWizard, setShowReportWizard] = useState(false);
  const [showTriageDrawer, setShowTriageDrawer] = useState(false);

  // Navigation croisée entre Diagnostic / Encyclopédie / Boîte à outils
  const tabMemoryRef = useRef<Record<string, CockpitTabId>>({});
  const [ticketPane, setTicketPaneState] = useState<CockpitTabId>('ticket-diagnostic');
  const [guideFocusKeyword, setGuideFocusKeyword] = useState<string | null>(null);
  const [openGuideId, setOpenGuideId] = useState<string | null>(null);
  const [toolboxSubTab, setToolboxSubTab] = useState<ToolboxSubTab>('bios');
  const [toolboxQuery, setToolboxQuery] = useState<string>('');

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
  const [reportAgeYears, setReportAgeYears] = useState<number | null>(null);
  const [reportBarrier, setReportBarrier] = useState<RepairBarrier | null>(null);
  const latestDiagResultRef = useRef<Record<string, DiagnosticSavedResult | null | undefined>>({});
  const latestConsultedGuidesRef = useRef<Record<string, string[]>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedTechId) localStorage.setItem(storageKey, selectedTechId);
  }, [selectedTechId, storageKey]);

  const activeTech = technicians.find((t) => t.id === selectedTechId) || null;
  const myActiveTickets = activeTech
    ? tickets.filter(
        (t) => t.assignedTechId === activeTech.id && ['assigne', 'en_cours'].includes(t.status)
      )
    : [];

  const activeTicket =
    myActiveTickets.find((t) => t.id === activeTicketId) || myActiveTickets[0] || null;

  useEffect(() => {
    setReportAgeYears(
      typeof activeTicket?.extraData?.deviceAgeYears === 'number'
        ? activeTicket.extraData.deviceAgeYears
        : null
    );
    setReportBarrier(activeTicket?.extraData?.repairBarrier ?? null);
  }, [activeTicket?.id]);

  const selectTicketPane = useCallback(
    (next: CockpitTabId) => {
      if (activeTicket?.id) {
        tabMemoryRef.current[activeTicket.id] = next;
      }
      setTicketPaneState(next);
    },
    [activeTicket?.id]
  );

  // Ouverture adaptative et mémoire d'onglet par ticket
  useEffect(() => {
    setShowReportWizard(false);
    setShowTriageDrawer(false);
    setReportSubStep(1);
    setGuideFocusKeyword(null);
    setOpenGuideId(null);
    setToolboxQuery('');
    if (!activeTicket) {
      setTicketPaneState('ticket-diagnostic');
      return;
    }
    const remembered = tabMemoryRef.current[activeTicket.id];
    setTicketPaneState(remembered || defaultTabForTicket(activeTicket));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const detectedBios = useMemo(
    () => (activeTicket ? findBiosEntryForTicket(activeTicket) : null),
    [activeTicket]
  );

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
    setReportAgeYears(null);
    setReportBarrier(null);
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

  const handleSaveDiagnosticState = useCallback(
    async (patch: {
      diagnosticTrail?: DiagnosticTrailEntry[];
      diagnosticResult?: DiagnosticSavedResult | null;
    }) => {
      if (!activeTicket) return;
      if (patch.diagnosticResult !== undefined) {
        latestDiagResultRef.current[activeTicket.id] = patch.diagnosticResult;
      }
      const persistedGuides = latestConsultedGuidesRef.current[activeTicket.id];
      await networkManager.writeToDatabase('tickets', 'put', {
        ...activeTicket,
        updatedAt: Date.now(),
        extraData: {
          ...activeTicket.extraData,
          ...(persistedGuides ? { consultedGuideIds: persistedGuides } : {}),
          ...(patch.diagnosticTrail !== undefined
            ? { diagnosticTrail: patch.diagnosticTrail }
            : {}),
          ...(patch.diagnosticResult !== undefined
            ? { diagnosticResult: patch.diagnosticResult }
            : {})
        }
      });
      await onReload();
    },
    [activeTicket, onReload]
  );

  const handleConsultGuide = useCallback(
    async (guideId: string) => {
      if (!activeTicket || !guideId) return;
      const existing =
        latestConsultedGuidesRef.current[activeTicket.id] ||
        (Array.isArray(activeTicket.extraData?.consultedGuideIds)
          ? activeTicket.extraData!.consultedGuideIds!
          : []);
      if (existing.includes(guideId)) return;
      const nextGuides = [...existing, guideId];
      latestConsultedGuidesRef.current[activeTicket.id] = nextGuides;
      const persistedDiag = latestDiagResultRef.current[activeTicket.id];
      await networkManager.writeToDatabase('tickets', 'put', {
        ...activeTicket,
        updatedAt: Date.now(),
        extraData: {
          ...activeTicket.extraData,
          ...(persistedDiag !== undefined ? { diagnosticResult: persistedDiag } : {}),
          consultedGuideIds: nextGuides
        }
      });
      await onReload();
    },
    [activeTicket, onReload]
  );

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
    showToast('Demande envoyée aux Animateurs Assistants.', 'info');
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

  // Ouverture du bilan final pré-rempli depuis le diagnostic et les fiches consultées
  const handleOpenReportWizard = () => {
    if (activeTicket) {
      const refDiag = latestDiagResultRef.current[activeTicket.id];
      const savedDiag =
        refDiag !== undefined
          ? refDiag ?? undefined
          : (activeTicket.extraData?.diagnosticResult as DiagnosticSavedResult | undefined);
      const consultedIds =
        latestConsultedGuidesRef.current[activeTicket.id] ||
        (Array.isArray(activeTicket.extraData?.consultedGuideIds)
          ? activeTicket.extraData!.consultedGuideIds!
          : []);
      const consultedGuides = GUIDES_LOCAUX.filter((g) => consultedIds.includes(g.id));

      const suggestedStatus: TicketStatus = savedDiag?.statusSuggestion || 'repare';
      const suggestedFollowUp: FollowUpType = savedDiag?.followUpType || 'aucune';
      const suggestedPart =
        savedDiag?.followUpPart ||
        consultedGuides.find((g) => Boolean(g.suggestedPart))?.suggestedPart ||
        REPLACEMENT_PARTS_OPTIONS[0];

      const actionSet = new Set<string>(savedDiag?.actions || []);
      for (const g of consultedGuides) {
        for (const a of g.suggestedActions || []) {
          actionSet.add(a);
        }
      }

      setReportStatus(suggestedStatus);
      setFollowUpType(suggestedFollowUp);
      if (suggestedPart && (REPLACEMENT_PARTS_OPTIONS as readonly string[]).includes(suggestedPart)) {
        setFollowUpPart(suggestedPart);
      }
      if (actionSet.size > 0) {
        setReportActions(Array.from(actionSet));
      }
      if (!reportNote.trim() && savedDiag?.cause) {
        setReportNote(`Diagnostic : ${savedDiag.cause}`);
      }
    }
    setReportSubStep(1);
    setShowReportWizard(true);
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
        deviceAgeYears: reportAgeYears,
        repairBarrier: statusToSave === 'non_reparable' ? reportBarrier : null,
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
        weightKg: activeTicket.weightKg || 1.5,
        co2Kg: CO2E_AVOIDED_FACTORS_KG[activeTicket.objectCategory] ?? 45
      });
    }
    showToast(toastLabel, 'success');
    setActiveTicketId('');
    setShowReportWizard(false);
    setReportSubStep(1);
    await onReload();
  };

  const handleSaveFinalReport = async () => {
    await persistTicketCompletion(reportStatus, followUpType, 'Rapport de réparation enregistré.');
  };

  const handleQuickValidate = async () => {
    await persistTicketCompletion('repare', 'aucune', 'Appareil validé comme réparé.');
  };

  // Sélection du poste réparateur
  if (!activeTech) {
    return (
      <div className="w-full h-full min-h-0 flex flex-col">
        <ScrollZone className="flex-1 pr-1">
          <Card padding="lg" className="max-w-3xl mx-auto space-y-5">
            <h3 className="text-lg font-extrabold text-app-text flex items-center gap-2">
              <Wrench size={20} className="text-app-primary-ink" aria-hidden="true" />
              <span>Qui êtes-vous aujourd’hui ?</span>
            </h3>
            {technicians.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {technicians.map((tech) => (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => setSelectedTechId(tech.id)}
                    className="min-h-16 p-4 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left cursor-pointer transition-colors"
                  >
                    <span className="font-bold text-base text-app-text block">{tech.name}</span>
                    <span className="text-xs text-app-text-muted">
                      {tech.tableNumber ? `Table ${tech.tableNumber}` : 'Sans table'} ·{' '}
                      {tech.specialties.join(', ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <form onSubmit={handleQuickCreateTech} className="@container pt-4 border-t border-app-card-border space-y-3">
              <span className="text-xs font-bold text-app-text-muted block">
                Ou créer mon poste rapidement :
              </span>
              <div className="grid grid-cols-1 @md:grid-cols-3 gap-2.5">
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
                <Button type="submit" variant="primary" size="md">
                  <Plus size={15} aria-hidden="true" />
                  <span>Rejoindre</span>
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['laptop', 'pc_tour', 'cellulaire', 'tablette', 'autre'].map((spec) => {
                  const active = newSpecs.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() =>
                        setNewSpecs((prev) =>
                          prev.includes(spec) ? prev.filter((s) => s !== spec) : [...prev, spec]
                        )
                      }
                      className={`min-h-9 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-primary text-secondary border-primary'
                          : 'bg-app-surface-subtle text-app-text-muted border-app-card-border'
                      }`}
                    >
                      {spec.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>
            </form>
          </Card>
        </ScrollZone>
      </div>
    );
  }

  // File d'attente intelligente si aucun appareil actif
  if (!activeTicket) {
    return (
      <div className="w-full max-w-4xl mx-auto h-full min-h-0 flex flex-col gap-3 court:gap-2">
        <Card padding="sm" className="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-sm font-bold text-app-text">
              {activeTech.name} {activeTech.tableNumber ? `· Table ${activeTech.tableNumber}` : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Numéro de table du réparateur"
              value={activeTech.tableNumber ?? ''}
              onChange={async (e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                await networkManager.writeToDatabase('technicians', 'put', {
                  ...activeTech,
                  tableNumber: val
                });
                await onReload();
                showToast(
                  val ? `Table ${val} sélectionnée` : 'Mode mobile sélectionné',
                  'success'
                );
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
            <Button variant="subtle" size="md" onClick={() => setSelectedTechId('')}>
              <span className="sm:hidden">Profil</span>
              <span className="max-sm:hidden">Changer de profil</span>
            </Button>
          </div>
        </Card>

        <Card padding="md" className="flex-1 min-h-0 flex flex-col gap-3 court:gap-2">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-app-text flex items-center gap-2">
              <Users size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span>
                File d’attente : {waitingPeopleCount}{' '}
                {waitingPeopleCount > 1 ? 'personnes' : 'personne'}
                {waitingTickets.length !== waitingPeopleCount
                  ? ` (${waitingTickets.length} appareils)`
                  : ''}
              </span>
            </h3>
            {waitingPeopleCount > 0 && (
              <Badge tone="neutral">Attente max : {maxWaitMinutes} min</Badge>
            )}
          </div>

          {waitingTickets.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="Aucun appareil en attente"
              description="Les prochains appareils enregistrés à l’accueil apparaîtront automatiquement ici."
              className="py-5 rounded-xl"
            />
          ) : (
            <ScrollZone aria-label="Appareils en attente" className="flex-1 space-y-2.5 court:space-y-2">
              {waitingTickets.map((t, index) => {
                const compat = isCompatible(t, activeTech);
                const waitMin = Math.max(0, Math.round((nowMs - t.createdAt) / 60000));
                return (
                  <div
                    key={t.id}
                    data-testid="appareil-en-attente"
                    className={`p-3 sm:p-4 court:p-2 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 court:gap-2 ${
                      compat
                        ? 'bg-app-primary-soft border-app-primary-soft-border'
                        : 'bg-app-surface-subtle border-app-card-border'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {compat && (
                          <Badge tone="primary">
                            <Star size={11} aria-hidden="true" />
                            <span>Recommandé pour toi</span>
                          </Badge>
                        )}
                        <h4 className="font-extrabold text-base text-app-text">{t.objectName}</h4>
                        <Badge tone="neutral">Attente : {waitMin} min</Badge>
                      </div>
                      <p className="text-xs text-app-text-muted line-clamp-2">
                        Participant : <strong className="text-app-text">{t.visitorName}</strong> ·{' '}
                        {t.initialDiagnosis}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => handleTakeTicket(t)}
                      data-primary-action={index === 0 ? true : undefined}
                      className="shrink-0 rounded-lg"
                    >
                      <span>Prendre cet appareil</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </ScrollZone>
          )}
        </Card>
        <p className="shrink-0 text-center text-xs text-app-text-muted max-sm:hidden court:hidden">
          Un visiteur souhaite devenir bénévole ? Orientez-le vers <strong className="text-app-text">l&apos;Accueil</strong>, un <strong className="text-app-text">Assistant</strong> ou un <strong className="text-app-text">Administrateur</strong>.
        </p>
      </div>
    );
  }

  const diagnosticChecks: string[] = Array.isArray(activeTicket.extraData?.diagnosticChecks)
    ? activeTicket.extraData.diagnosticChecks
    : [];
  const serviceStartMs =
    activeTicket.extraData?.serviceStartedAt || activeTicket.updatedAt || activeTicket.createdAt;
  const elapsedMinutes = Math.max(0, Math.round((nowMs - serviceStartMs) / 60000));
  const triage = activeTicket.extraData?.triage as TriageDetails | undefined;
  const needsBackupWarning = Boolean(
    triage &&
      !triage.hasBackup &&
      (triage.domain === 'logiciel' ||
        triage.symptomIds?.some((s) => /linux|demarrage|compte|stockage|lent/i.test(s)))
  );

  return (
    <div className="w-full max-w-4xl mx-auto h-full min-h-0 flex flex-col gap-2.5 court:max-w-none court:grid court:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] court:grid-rows-[minmax(0,1fr)_auto_auto] court:gap-1.5">
      <div className="shrink-0 court:min-h-0 court:col-start-1 flex flex-col gap-2 court:gap-1.5">
        {/* Multi-appareils assignés */}
        {myActiveTickets.length > 1 && (
          <ScrollZone
            horizontal
            aria-label="Mes appareils"
            className="shrink-0 flex gap-2"
          >
            {myActiveTickets.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTicketId(t.id)}
                className={`shrink-0 min-h-10 px-3.5 py-1.5 rounded-xl font-bold text-xs cursor-pointer border ${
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

        {/* BANDEAU CONTEXTUEL COMPACT 2 LIGNES + TIROIR PRÉ-TRIAGE */}
        <ScrollZone className="court:flex-1 court:min-h-0">
          <section
            aria-label="Fiche technique de l'appareil"
            className="bg-app-card border border-app-card-border p-2.5 sm:p-3.5 court:p-2 [--radius-outer:1rem] [--radius-pad:0.625rem] sm:[--radius-pad:0.875rem] court:[--radius-pad:0.5rem] rounded-2xl shadow-sm space-y-2 court:space-y-1"
          >
            {/* Ligne 1 : Nom appareil + chrono + file + actions compactes */}
            <div className="flex flex-wrap items-center justify-between gap-2 court:gap-1.5">
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <h3 className="text-base sm:text-lg court:text-sm font-extrabold text-app-text truncate">
              {activeTicket.objectName}
            </h3>
            <Badge
              tone={
                elapsedMinutes > 45 ? 'danger' : elapsedMinutes >= 30 ? 'warning' : 'success'
              }
            >
              <Timer size={11} aria-hidden="true" />
              <span>{elapsedMinutes} min</span>
            </Badge>
            <Badge
              data-testid="pastille-file-attente"
              tone={
                waitingPeopleCount >= 6 || maxWaitMinutes >= 45
                  ? 'danger'
                  : waitingPeopleCount >= 3 || maxWaitMinutes >= 30
                    ? 'warning'
                    : 'neutral'
              }
            >
              <Users size={11} aria-hidden="true" />
              <span>
                {waitingPeopleCount === 0 ? '0 en file' : `${waitingPeopleCount} en file`}
              </span>
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="subtle"
              size="icon-sm"
              onClick={handleCallTable}
              aria-label={`Appeler Table ${activeTech.tableNumber || '?'}`}
              title={`Appeler Table ${activeTech.tableNumber || '?'}`}
            >
              <Megaphone size={14} aria-hidden="true" />
            </Button>
            <Button
              variant="subtle"
              size="icon-sm"
              onClick={handleRequestHelp}
              aria-label="Assistant"
              title="Demander un Animateur Assistant"
            >
              <HandHeart size={14} aria-hidden="true" />
            </Button>
            <Button
              variant="danger"
              size="icon-sm"
              onClick={handleReleaseTicket}
              data-testid="btn-remettre-en-file"
              aria-label="Remettre en file"
              title="Remettre cet appareil en file d’attente"
            >
              <Undo2 size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Ligne 2 : Participant + OS/Catégorie + Pilule BIOS auto-filtrée + Tiroir Pré-triage + Alertes critiques */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-app-text">
            {activeTicket.visitorName}
            {activeTicket.extraData?.contact?.pronouns
              ? ` (${activeTicket.extraData.contact.pronouns})`
              : ''}
          </span>
          <span className="text-app-text-muted">·</span>
          <span className="text-app-text-muted">
            {activeTicket.objectCategory.replace('_', ' ')} · {activeTicket.operatingSystem}
          </span>

          {detectedBios && (
            <button
              type="button"
              onClick={() => {
                setToolboxSubTab('bios');
                setToolboxQuery(detectedBios.brand.split(' ')[0] || '');
                selectTicketPane('ticket-tools');
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink font-bold hover:opacity-90 cursor-pointer"
            >
              <KeyRound size={11} aria-hidden="true" />
              <span>BIOS : {detectedBios.biosKey}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTriageDrawer((v) => !v)}
            aria-expanded={showTriageDrawer}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-app-surface-subtle border border-app-card-border text-app-text-muted hover:text-app-text font-semibold cursor-pointer"
          >
            <span>Pré-triage</span>
            <ChevronDown
              size={12}
              className={`transition-transform duration-150 ${showTriageDrawer ? 'rotate-180' : ''}`}
            />
          </button>

          {triage?.liquidOrDrop && (
            <Badge tone="danger">
              <AlertTriangle size={11} aria-hidden="true" />
              Chute / Liquide signalé
            </Badge>
          )}
          {needsBackupWarning && (
            <Badge tone="warning">
              <AlertTriangle size={11} aria-hidden="true" />
              Sauvegarde non confirmée
            </Badge>
          )}
        </div>

        {/* Tiroir dépliable Pré-triage + symptôme */}
        {showTriageDrawer && (
          <div
            aria-label="Indices de pré-triage"
            className="rounded-concentric bg-app-surface-subtle border border-app-card-border p-2.5 space-y-1.5 text-xs"
          >
            <p className="text-app-text font-semibold">
              {activeTicket.initialDiagnosis || 'Aucun symptôme précisé.'}
            </p>
            {triage && (
              <div className="flex flex-wrap gap-1.5">
                {triage.powerState === 'allume' && <Badge tone="success">S’allume</Badge>}
                {triage.powerState === 'ne_sallume_pas' && (
                  <Badge tone="danger">Ne s’allume pas</Badge>
                )}
                {triage.powerState === 'intermittent' && (
                  <Badge tone="warning">Allumage intermittent</Badge>
                )}
                {triage.hasCharger && <Badge tone="neutral">Chargeur présent</Badge>}
                {triage.hasBackup && <Badge tone="success">Sauvegarde faite</Badge>}
                {Array.isArray(triage.symptomDetails) &&
                  triage.symptomDetails.map((detail) => (
                    <Badge key={detail} tone="primary">
                      {detail}
                    </Badge>
                  ))}
              </div>
            )}
          </div>
        )}
      </section>
      </ScrollZone>
      </div>

      {!showReportWizard ? (
        <>
          {/* 3 ONGLETS DU COCKPIT : Diagnostic / Encyclopédie / Boîte à outils */}
          <TabSwitcher
            tabs={[
              { id: 'ticket-diagnostic', label: 'Diagnostic', icon: Stethoscope },
              { id: 'ticket-guides', label: 'Encyclopédie', icon: BookOpen },
              { id: 'ticket-tools', label: 'Boîte à outils', icon: Wrench }
            ]}
            currentTab={ticketPane}
            onTabChange={(id) => selectTicketPane(id as CockpitTabId)}
            ariaLabel="Outils du réparateur"
            pillId="ticketPanePill"
            className="self-start court:col-start-1"
          />

          <div className="flex-1 min-h-0 flex court:col-start-2 court:row-start-1 court:row-span-3">
            {ticketPane === 'ticket-diagnostic' ? (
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
                  onSaveDiagnosticState={handleSaveDiagnosticState}
                  onSelectGuideKeyword={(kw) => {
                    setGuideFocusKeyword(kw);
                    setOpenGuideId(null);
                    selectTicketPane('ticket-guides');
                  }}
                  onOpenGuide={(guideId) => {
                    setOpenGuideId(guideId);
                    void handleConsultGuide(guideId);
                    selectTicketPane('ticket-guides');
                  }}
                  onOpenTool={(tab, q) => {
                    setToolboxSubTab(tab);
                    setToolboxQuery(q || '');
                    selectTicketPane('ticket-tools');
                  }}
                  onSwitchToGuides={() => selectTicketPane('ticket-guides')}
                />
              </ScrollZone>
            ) : ticketPane === 'ticket-guides' ? (
              <ScrollZone
                id="panel-ticket-guides"
                role="tabpanel"
                aria-labelledby="tab-ticket-guides"
                className="flex-1"
              >
                <IfixitGuidesPanel
                  ticket={activeTicket}
                  embedded
                  focusKeyword={guideFocusKeyword}
                  openGuideId={openGuideId}
                  onClearOpenGuideId={() => setOpenGuideId(null)}
                  onConsultGuide={(gId) => void handleConsultGuide(gId)}
                  techName={activeTech.name}
                  onOpenDiagnostic={() => selectTicketPane('ticket-diagnostic')}
                />
              </ScrollZone>
            ) : (
              <ScrollZone
                id="panel-ticket-tools"
                role="tabpanel"
                aria-labelledby="tab-ticket-tools"
                className="flex-1"
              >
                <RepairToolboxPanel
                  ticket={activeTicket}
                  initialSubTab={toolboxSubTab}
                  initialQuery={toolboxQuery}
                  onOpenGuide={(guideId) => {
                    setOpenGuideId(guideId);
                    void handleConsultGuide(guideId);
                    selectTicketPane('ticket-guides');
                  }}
                />
              </ScrollZone>
            )}
          </div>

          {/* CLÔTURE : 1 bouton primaire clair toujours accessible */}
          <div className="shrink-0 flex justify-end court:col-start-1">
            <Button
              variant="primary"
              size="lg"
              onClick={handleOpenReportWizard}
              data-primary-action
              aria-label="Terminer la réparation"
              className="w-full sm:w-auto court:min-h-10 court:py-1.5 shadow-md"
            >
              <CheckCircle size={18} aria-hidden="true" />
              <span>Terminer la réparation</span>
            </Button>
          </div>
        </>
      ) : (
        /* RAPPORT FINAL EN 3 QUESTIONS (pré-rempli depuis diagnostic + fiches) */
        <ScrollZone kind="page" className="flex-1 @container court:col-span-2">
          <Card padding="lg" className="space-y-5 court:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="primary" aria-live="polite">
                Rapport final · Question {reportSubStep} sur 3
              </Badge>
              <Button variant="subtle" size="sm" onClick={() => setShowReportWizard(false)}>
                <ArrowLeft size={13} aria-hidden="true" />
                <span>Revenir à la fiche</span>
              </Button>
            </div>

            {reportSubStep === 1 && (
              <div className="space-y-4">
                <h4 className="text-xl font-extrabold text-app-text">Quel est le résultat ?</h4>
                <div className="grid grid-cols-1 @md:grid-cols-3 gap-3">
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
                      className={`min-h-20 p-4 rounded-xl border-2 font-extrabold text-base cursor-pointer transition-colors ${
                        reportStatus === opt.id
                          ? 'bg-primary text-secondary border-primary'
                          : 'bg-app-surface-subtle text-app-text border-app-card-border hover:border-app-primary-soft-border'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="pt-2 border-t border-app-card-border flex justify-end">
                  <Button variant="secondary" size="md" onClick={handleQuickValidate}>
                    <Zap size={16} aria-hidden="true" />
                    <span>Valider rapidement</span>
                  </Button>
                </div>
              </div>
            )}

            {reportSubStep === 2 && (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xl font-extrabold text-app-text">Actions réalisées</h4>
                  <p className="text-xs text-app-text-muted mt-1">
                    Faire avec le participant · Si des fichiers temporaires ont été copiés sur un SSD
                    de l’équipe, confirmez leur effacement.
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
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 text-left text-xs font-bold cursor-pointer flex items-center justify-between ${
                          selected
                            ? 'bg-primary text-secondary border-primary'
                            : 'bg-app-surface-subtle text-app-text border-app-card-border'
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
                  <Button variant="subtle" size="md" onClick={() => setReportSubStep(1)}>
                    Retour
                  </Button>
                  <Button variant="primary" size="lg" onClick={() => setReportSubStep(3)}>
                    <span>Continuer</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}

            {reportSubStep === 3 && (
              <div className="space-y-4">
                <h4 className="text-xl font-extrabold text-app-text">
                  Suite proposée au participant
                </h4>
                {reportStatus === 'repare' && (
                  <p className="text-xs text-app-primary-ink font-semibold">
                    Pensez à proposer une photo avec la pancarte « Réparé ! » (avec l’accord du
                    participant).
                  </p>
                )}
                {reportStatus === 'non_reparable' && (
                  <p className="text-xs text-warning font-semibold">
                    Rappelez au participant qu’il repart avec son appareil (points de dépôt :
                    recyclermeselectroniques.ca).
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['aucune', 'piece_rechange', 'boutique_insertech', 'recyclage'] as FollowUpType[]).map(
                    (ft) => (
                      <button
                        key={ft}
                        type="button"
                        onClick={() => setFollowUpType(ft)}
                        className={`min-h-16 p-4 rounded-xl border-2 text-left font-bold text-xs sm:text-sm cursor-pointer ${
                          followUpType === ft
                            ? 'bg-primary text-secondary border-primary'
                            : 'bg-app-surface-subtle text-app-text border-app-card-border'
                        }`}
                      >
                        {FOLLOW_UP_LABELS[ft]}
                      </button>
                    )
                  )}
                </div>

                {followUpType === 'piece_rechange' && (
                  <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2 pt-2">
                    {REPLACEMENT_PARTS_OPTIONS.map((part) => (
                      <button
                        key={part}
                        type="button"
                        onClick={() => setFollowUpPart(part)}
                        className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          followUpPart === part
                            ? 'bg-app-primary-soft text-app-primary-ink border-app-primary-soft-border'
                            : 'bg-app-surface-subtle text-app-text border-app-card-border'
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
                            ? 'bg-app-primary-soft text-app-primary-ink border-app-primary-soft-border'
                            : 'bg-app-surface-subtle text-app-text border-app-card-border'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {reportStatus === 'non_reparable' && (
                  <div className="space-y-2 pt-2 border-t border-app-card-border">
                    <span className="text-xs font-bold text-app-text block">
                      Obstacle principal à la réparation (optionnel — Droit à la réparation)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {REPAIR_BARRIER_OPTIONS.map((opt) => {
                        const selected = reportBarrier === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setReportBarrier(selected ? null : opt.id)}
                            className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                              selected
                                ? 'bg-primary text-secondary border-primary'
                                : 'bg-app-surface-subtle text-app-text border-app-card-border'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-app-card-border">
                  <span className="text-xs font-bold text-app-text block">
                    Âge estimé de l’appareil (optionnel)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {DEVICE_AGE_BRACKETS.map((bracket) => {
                      const selected = reportAgeYears === bracket.years;
                      return (
                        <button
                          key={bracket.label}
                          type="button"
                          onClick={() => setReportAgeYears(bracket.years)}
                          className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                            selected
                              ? 'bg-app-primary-soft text-app-primary-ink border-app-primary-soft-border'
                              : 'bg-app-surface-subtle text-app-text border-app-card-border'
                          }`}
                        >
                          {bracket.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-between gap-3 pt-2">
                  <Button variant="subtle" size="md" onClick={() => setReportSubStep(2)}>
                    Retour
                  </Button>
                  <Button variant="primary" size="lg" onClick={handleSaveFinalReport}>
                    <CheckCircle size={18} aria-hidden="true" />
                    <span>Enregistrer le rapport</span>
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </ScrollZone>
      )}
    </div>
  );
}
