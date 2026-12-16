import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Gift,
  GraduationCap,
  MapPin,
  MinusCircle,
  Pause,
  Play,
  Plus,
  PlusCircle,
  RotateCcw,
  Ticket,
  Timer,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
  XCircle,
  Zap
} from 'lucide-react';
import type {
  EventSettings,
  GenericAttendee,
  Participant,
  RaffleState,
  RepairTicket,
  Technician,
  TrackState,
  WorkRole
} from '../../types';
import { db, registerSyncListener } from '../../db';
import { networkManager } from '../../network';
import { computeEventLiveSummary, type KpiTone } from '../../utils/adminMetrics';
import { isInstallActive, isInstallDone, isInstallFailed, MAX_COMPUTERS_PER_VOLUNTEER } from '../../utils/installFest';
import { getRankedParticipants, hasValidTime } from '../../utils/ranking';
import {
  getEligibleParticipants,
  getRaffleDraws,
  getVisibleRaffleDraws,
  RAFFLE_DURATION_MS,
  readStoredRaffle,
  storeRaffle
} from '../../utils/raffle';
import {
  PENALTY_STEP_MS,
  clampValidTimeMs,
  formatPenaltyLabel,
  getParticipantPenaltyMs
} from '../../utils/time';
import { useTrackElapsed } from '../../hooks/useTrackElapsed';
import { formatTime } from '../shared/Stopwatch';
import Card from '../shared/Card';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import Modal from '../shared/Modal';
import EmptyState from '../shared/EmptyState';
import ParticipantTimeModal from '../shared/ParticipantTimeModal';
import RaffleSpinner from '../shared/RaffleSpinner';
import ContactForm from '../shared/ContactForm';
import { PrizeImage } from '../shared/PrizeEditorModal';
import { getContestPrizes } from '../../utils/prizes';
import {
  ContactDraft,
  ContactErrors,
  buildContactInfo,
  emptyContactDraft,
  firstContactError,
  fullName,
  validateContact
} from '../../utils/contact';
import ScrollZone from '../shared/ScrollZone';
import { confirmDialog } from '../shared/ConfirmDialog';
import { HolidaySnowCap } from '../shared/HolidayDecorations';
import { useHolidayMode } from '../../utils/holidayTheme';
import { showToast } from '../shared/Toast';

interface AdminDirectViewProps {
  event: EventSettings;
  requestedSection?: string | null;
  onClearRequestedSection?: () => void;
  onSwitchRole: (role: WorkRole) => void;
  onUpdateEvent: (updated: EventSettings) => Promise<void>;
}

const KPI_ACTIVE_RING: Record<KpiTone, string> = {
  neutral: 'bg-app-card border-2 border-primary text-app-text shadow-xs',
  primary: 'bg-app-primary-soft border-2 border-primary text-app-primary-ink shadow-xs',
  success: 'bg-success-soft border-2 border-success text-success shadow-xs',
  warning: 'bg-warning-soft border-2 border-warning text-warning shadow-xs',
  danger: 'bg-danger-soft border-2 border-danger text-danger shadow-xs',
  info: 'bg-info-soft border-2 border-info text-info shadow-xs'
};

const KPI_IDLE: Record<KpiTone, string> = {
  neutral: 'bg-app-surface-subtle border border-app-card-border text-app-text',
  primary: 'bg-app-surface-subtle border border-app-card-border text-app-text',
  success: 'bg-app-surface-subtle border border-app-card-border text-app-text',
  warning: 'bg-warning-soft/50 border border-warning-border text-warning',
  danger: 'bg-danger-soft/60 border border-danger-border text-danger',
  info: 'bg-app-surface-subtle border border-app-card-border text-app-text'
};

function TrackLiveCard({
  track,
  onStartPause,
  onRelease,
  onOpenAssign,
  onAdjustTime,
  onSaveTrack
}: {
  track: TrackState;
  onStartPause: (track: TrackState) => void;
  onRelease: (trackId: number) => void;
  onOpenAssign?: (trackId: number) => void;
  onAdjustTime: (track: TrackState, deltaMs: number) => void;
  onSaveTrack: (track: TrackState) => void;
}) {
  const elapsed = useTrackElapsed(track);
  const occupied = Boolean(track.participantId && track.participantId !== 'autre-evenement');
  const blockedOther = track.participantId === 'autre-evenement';
  const hasElapsed = track.isRunning || elapsed > 0;
  const penaltyMs = track.penaltyMs ?? 0;
  const penaltyLabel = formatPenaltyLabel(penaltyMs);

  return (
    <Card padding="sm" variant={track.isRunning ? 'highlight' : 'default'} className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Badge tone={track.isRunning ? 'success' : occupied ? 'primary' : 'neutral'}>
            Piste {track.trackId}
          </Badge>
          {penaltyLabel && (
            <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
              {penaltyLabel}
            </Badge>
          )}
          {track.judgeName && (
            <span className="text-micro text-app-text-muted truncate">Juge : {track.judgeName}</span>
          )}
        </div>
        <span className="font-mono font-bold text-base tabular-nums text-app-text">
          {formatTime(elapsed)}
        </span>
      </div>

      {blockedOther ? (
        <p className="text-xs text-app-text-muted">Occupée par une autre activité</p>
      ) : occupied ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-app-text truncate">
              {track.participantName}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                size="sm"
                variant={track.isRunning ? 'secondary' : 'primary'}
                onClick={() => onStartPause(track)}
                aria-label={track.isRunning ? `Mettre en pause la piste ${track.trackId}` : `Démarrer la piste ${track.trackId}`}
              >
                {track.isRunning ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                <span>{track.isRunning ? 'Pause' : 'Démarrer'}</span>
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => onRelease(track.trackId)}
                title="Libérer la piste"
                aria-label={`Libérer la piste ${track.trackId}`}
              >
                <RotateCcw size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>

          {hasElapsed && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-app-card-border">
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => onAdjustTime(track, -PENALTY_STEP_MS)}
                  aria-label={`Retirer 10 secondes, piste ${track.trackId}`}
                >
                  <MinusCircle size={14} className="text-success" aria-hidden="true" />
                  <span>-10 s</span>
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => onAdjustTime(track, PENALTY_STEP_MS)}
                  aria-label={`Ajouter 10 secondes, piste ${track.trackId}`}
                >
                  <PlusCircle size={14} className="text-warning" aria-hidden="true" />
                  <span>+10 s</span>
                </Button>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSaveTrack(track)}
                aria-label={`Valider le temps de ${track.participantName || 'ce joueur'}, piste ${track.trackId}`}
              >
                <Check size={14} className="text-success" aria-hidden="true" />
                <span>Valider</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-app-text-muted">Piste libre</span>
          {onOpenAssign && (
            <Button size="sm" variant="subtle" onClick={() => onOpenAssign(track.trackId)}>
              <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Assigner</span>
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

export default function AdminDirectView({
  event,
  requestedSection,
  onClearRequestedSection,
  onSwitchRole,
  onUpdateEvent
}: AdminDirectViewProps) {
  const holidayEnabled = useHolidayMode(event);
  const [tickets, setTickets] = useState<RepairTicket[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [attendees, setAttendees] = useState<GenericAttendee[]>([]);
  const [rawTracks, setRawTracks] = useState<Record<number, TrackState>>(() => ({
    ...networkManager.getTracksForEvent(event.id)
  }));
  const [now, setNow] = useState(() => Date.now());

  // Modales d'action rapide sans sélecteur natif encombrant
  const [assignTargetTech, setAssignTargetTech] = useState<Technician | null>(null);
  const [moveTicket, setMoveTicket] = useState<RepairTicket | null>(null);
  const [assignTicket, setAssignTicket] = useState<RepairTicket | null>(null);
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [raffle, setRaffle] = useState<RaffleState>(() => readStoredRaffle(event.id));
  const [isAdminRegisterOpen, setIsAdminRegisterOpen] = useState(false);
  const [adminContactDraft, setAdminContactDraft] = useState<ContactDraft>(() => emptyContactDraft('contest'));
  const [adminContactErrors, setAdminContactErrors] = useState<ContactErrors>({});
  const [adminFormResetKey, setAdminFormResetKey] = useState(0);

  useEffect(() => {
    storeRaffle(event.id, raffle);
  }, [raffle]);

  useEffect(() => {
    if (raffle.status !== 'spinning' || !raffle.spinStartTime) return;
    const elapsed = networkManager.now() - raffle.spinStartTime;
    const timeLeft = RAFFLE_DURATION_MS - elapsed;
    if (timeLeft <= 0) {
      setRaffle((prev) => ({ ...prev, status: 'celebrating' }));
      return;
    }
    const timer = window.setTimeout(() => {
      setRaffle((prev) => ({ ...prev, status: 'celebrating' }));
    }, timeLeft);
    return () => window.clearTimeout(timer);
  }, [raffle.status, raffle.spinStartTime]);

  const loadData = async () => {
    try {
      const [tks, techs, parts, atts] = await Promise.all([
        db.tickets.where('eventId').equals(event.id).toArray(),
        db.technicians.where('eventId').equals(event.id).toArray(),
        db.participants.where('eventId').equals(event.id).toArray(),
        db.attendees.where('eventId').equals(event.id).toArray()
      ]);
      setTickets(tks.sort((a, b) => a.createdAt - b.createdAt));
      setTechnicians(techs.sort((a, b) => (a.tableNumber ?? 999) - (b.tableNumber ?? 999)));
      setParticipants(parts.sort((a, b) => b.registeredAt - a.registeredAt));
      setAttendees(atts.sort((a, b) => b.registeredAt - a.registeredAt));
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    void loadData();
    setRaffle(readStoredRaffle(event.id));
    const unsub = registerSyncListener(() => {
      void loadData();
    });
    networkManager.setActiveTracksEvent(event.id);
    setRawTracks({ ...networkManager.getTracksForEvent(event.id) });
    const unsubscribeTracks = networkManager.subscribeTracksSync(() => {
      setRawTracks({ ...networkManager.getTracksForEvent(event.id) });
    });
    const prevRaffleAction = networkManager.onRaffleAction;
    networkManager.onRaffleAction = (action) => {
      if (action.type === 'RAFFLE_START') {
        setRaffle({ status: 'spinning', winnerId: action.winnerId, spinStartTime: action.spinStartTime });
      } else if (action.type === 'RAFFLE_RESET') {
        setRaffle({ status: 'idle', winnerId: null, spinStartTime: null });
      }
      prevRaffleAction?.(action);
    };
    const channel = new BroadcastChannel(`insertech_teardown_sync_${event.id}`);
    const onChannelMessage = (e: MessageEvent) => {
      if (e.data?.type === 'RAFFLE_START') {
        setRaffle({ status: 'spinning', winnerId: e.data.winnerId, spinStartTime: e.data.spinStartTime });
      } else if (e.data?.type === 'RAFFLE_RESET') {
        setRaffle({ status: 'idle', winnerId: null, spinStartTime: null });
      }
    };
    channel.addEventListener('message', onChannelMessage);
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => {
      unsub();
      unsubscribeTracks();
      networkManager.onRaffleAction = prevRaffleAction ?? null;
      channel.removeEventListener('message', onChannelMessage);
      channel.close();
      window.clearInterval(timer);
    };
  }, [event.id]);

  const summary = useMemo(
    () => computeEventLiveSummary(event, { tickets, technicians, participants, attendees }, rawTracks, now),
    [event, tickets, technicians, participants, attendees, rawTracks, now]
  );

  // Onglets / Filtres KPI selon le type d'événement
  const concoursLiveLists = useMemo(() => {
    if (event.type !== 'kiosque_concours') return null;
    const activeTrackList = Object.values(rawTracks).filter(
      (tr) => Boolean(tr.participantId && tr.participantId !== 'autre-evenement')
    );
    const onTrackIds = new Set(activeTrackList.map((tr) => tr.participantId).filter(Boolean));
    const waitingCount = participants.filter((p) => !hasValidTime(p) && !onTrackIds.has(p.id)).length;
    const activeTrackCount = activeTrackList.length;
    const rankedCount = getRankedParticipants(participants).length;
    const eligibleCount = getEligibleParticipants(participants, getRaffleDraws(event)).length;
    return { waitingCount, activeTrackCount, rankedCount, eligibleCount };
  }, [event, participants, rawTracks]);

  const filterTabs = useMemo(() => {
    if (event.type === 'reparothon') {
      return [
        ...(summary.alerts.length > 0
          ? [{ id: 'alerts', label: 'Alertes', value: summary.alerts.length, tone: 'danger' as const }]
          : []),
        ...summary.kpis
      ];
    }
    if (event.type === 'kiosque_concours' && concoursLiveLists) {
      return [
        { id: 'queue', label: 'Joueurs en attente', value: concoursLiveLists.waitingCount, tone: 'neutral' as const },
        { id: 'tracks', label: 'Joueurs en cours', value: concoursLiveLists.activeTrackCount, tone: 'primary' as const },
        { id: 'ranked', label: 'Joueurs classés', value: concoursLiveLists.rankedCount, tone: 'success' as const },
        { id: 'tirage', label: 'Grand Tirage', value: concoursLiveLists.eligibleCount, tone: 'info' as const }
      ];
    }
    if (event.type === 'install_fest_linux') {
      return [
        ...summary.kpis.slice(0, 2),
        { id: 'techs', label: 'Bénévoles', value: technicians.length, tone: 'info' as const },
        summary.kpis[2]
      ];
    }
    return [
      ...summary.kpis,
      { id: 'help', label: 'À aider', value: attendees.filter((a) => a.extraData?.progression?.coachStatus === 'a_aider').length, tone: 'warning' as const }
    ];
  }, [event.type, summary, concoursLiveLists, technicians.length, attendees]);

  const defaultTab =
    event.type === 'reparothon'
      ? summary.alerts.length > 0
        ? 'alerts'
        : 'tables'
      : event.type === 'kiosque_concours'
        ? 'queue'
        : event.type === 'install_fest_linux'
          ? 'active'
          : 'present';

  const [activeFilter, setActiveFilter] = useState<string>(defaultTab);

  useEffect(() => {
    setActiveFilter(defaultTab);
  }, [event.id]);

  useEffect(() => {
    if (requestedSection) {
      setActiveFilter(requestedSection);
      onClearRequestedSection?.();
    }
  }, [requestedSection, onClearRequestedSection]);

  // --- Actions Réparothon ---
  const assignTicketToTech = async (ticket: RepairTicket, tech: Technician) => {
    const ts = Date.now();
    await networkManager.writeToDatabase('tickets', 'put', {
      ...ticket,
      status: 'en_cours',
      assignedTechId: tech.id,
      assignedTechName: tech.name,
      updatedAt: ts,
      extraData: {
        ...ticket.extraData,
        assignedAt: ticket.extraData?.assignedAt || ts,
        serviceStartedAt: ticket.extraData?.serviceStartedAt || ts,
        tableNumber: tech.tableNumber ?? null,
        repairStage: ticket.extraData?.repairStage || 'accueil_table',
        tableCallAt: ts
      }
    });
    await networkManager.writeToDatabase('technicians', 'put', {
      ...tech,
      status: 'occupe',
      currentTicketId: tech.currentTicketId || ticket.id
    });
    setAssignTargetTech(null);
    setMoveTicket(null);
    setAssignTicket(null);
    showToast(`${ticket.objectName} assigné à ${tech.name}.`, 'success');
    await loadData();
  };

  const resolveHelp = async (ticket: RepairTicket) => {
    await networkManager.writeToDatabase('tickets', 'put', {
      ...ticket,
      updatedAt: Date.now(),
      extraData: {
        ...ticket.extraData,
        helpRequest: { ...(ticket.extraData?.helpRequest || {}), active: false }
      }
    });
    showToast(`Demande d'aide levée pour ${ticket.objectName}.`, 'success');
    await loadData();
  };

  const togglePriority = async (ticket: RepairTicket) => {
    await networkManager.writeToDatabase('tickets', 'put', {
      ...ticket,
      updatedAt: Date.now(),
      extraData: { ...ticket.extraData, priority: !ticket.extraData?.priority }
    });
    await loadData();
  };

  const callTable = async (ticket: RepairTicket) => {
    await networkManager.writeToDatabase('tickets', 'put', {
      ...ticket,
      updatedAt: Date.now(),
      extraData: { ...ticket.extraData, tableCallAt: Date.now() }
    });
    showToast(`Appel affiché pour ${ticket.visitorName}.`, 'info');
  };

  // --- Actions Concours ---
  const tracks = useMemo(() => ({ ...rawTracks }), [rawTracks]);

  const handleTrackStartPause = (track: TrackState) => {
    if (track.isRunning && track.startTime !== null) {
      const elapsed = Math.max(1, networkManager.now() - track.startTime + track.elapsedBeforeStart);
      networkManager.sendChronoAction({ type: 'TIMER_STOP', trackId: track.trackId, elapsed, eventId: event.id });
    } else {
      networkManager.sendChronoAction({
        type: 'TIMER_START',
        trackId: track.trackId,
        startTime: networkManager.now(),
        elapsedBeforeStart: track.elapsedBeforeStart,
        eventId: event.id
      });
    }
  };

  const handleTrackRelease = (trackId: number) => {
    networkManager.sendChronoAction({ type: 'TRACK_RELEASE', trackId, eventId: event.id });
    networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId,
      participantId: null,
      participantName: null,
      eventId: event.id
    });
    showToast(`Piste ${trackId} libérée.`, 'info');
  };

  const handleAssignToTrack = (trackId: number, participant: Participant, autoAllocate = false) => {
    const res = networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId,
      participantId: participant.id,
      participantName: participant.name,
      eventId: event.id,
      autoAllocate
    });
    if (res.ok && res.trackId) {
      showToast(`${participant.name} placé sur la piste ${res.trackId}.`, 'success');
    }
  };

  const handleRegisterWaitingParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateContact(adminContactDraft, 'contest');
    setAdminContactErrors(errors);
    const firstErr = firstContactError(errors);
    if (firstErr) {
      document.getElementById(`admin-waiting-${firstErr === 'contact' ? 'phone' : firstErr}`)?.focus();
      return;
    }
    const nowTs = Date.now();
    const contact = buildContactInfo(adminContactDraft, 'contest', 'kiosque_concours', nowTs);
    const name = fullName(contact);

    const newParticipant: Participant = {
      id: 'part-' + Math.random().toString(36).substring(2, 11),
      eventId: event.id,
      name,
      email: contact.email,
      postalCode: contact.postalCode || undefined,
      timeMs: null,
      registeredAt: nowTs,
      extraData: {
        contact,
        ...(contact.consent.activity ? { consentContact: true, consentAt: contact.consent.activity } : {})
      }
    };

    await networkManager.writeToDatabase('participants', 'put', newParticipant);
    setAdminContactDraft(emptyContactDraft('contest'));
    setAdminContactErrors({});
    setAdminFormResetKey((k) => k + 1);
    setIsAdminRegisterOpen(false);
    await loadData();
    showToast(`${name} inscrit en attente !`, 'success');
  };

  const handleLaunchRaffle = async (markLastAbsent = false) => {
    const draws = [...getRaffleDraws(event)];
    if (markLastAbsent && draws.length > 0) {
      draws[draws.length - 1] = { ...draws[draws.length - 1], status: 'absent' };
    }
    const eligible = getEligibleParticipants(participants, draws);
    if (eligible.length === 0) {
      showToast('Aucun participant éligible pour le tirage.', 'warning');
      return;
    }
    const winner = eligible[Math.floor(Math.random() * eligible.length)];
    const spinStartTime = networkManager.now();
    setRaffle({ status: 'spinning', winnerId: winner.id, spinStartTime });
    networkManager.sendChronoAction({ type: 'RAFFLE_START', spinStartTime, winnerId: winner.id });
    const channel = new BroadcastChannel(`insertech_teardown_sync_${event.id}`);
    channel.postMessage({ type: 'RAFFLE_START', spinStartTime, winnerId: winner.id });
    channel.close();

    const nextDraw = {
      participantId: winner.id,
      name: winner.name,
      email: winner.email || '',
      postalCode: winner.postalCode || '',
      at: Date.now() + RAFFLE_DURATION_MS,
      status: 'gagnant' as const
    };
    await onUpdateEvent({
      ...event,
      extraData: {
        ...(event.extraData || {}),
        raffleWinners: [...draws, nextDraw],
        raffleWinnerId: winner.id,
        raffleWinnerName: winner.name
      }
    });
    showToast('Tirage au sort lancé !', 'info');
  };

  const handleResetRaffle = () => {
    setRaffle({ status: 'idle', winnerId: null, spinStartTime: null });
    networkManager.sendChronoAction({ type: 'RAFFLE_RESET' });
    const channel = new BroadcastChannel(`insertech_teardown_sync_${event.id}`);
    channel.postMessage({ type: 'RAFFLE_RESET' });
    channel.close();
  };

  const handleTrackAdjustTime = (track: TrackState, deltaMs: number) => {
    if (!track.participantId || track.participantId === 'autre-evenement') return;
    const nextPenaltyMs = (track.penaltyMs ?? 0) + deltaMs;
    if (track.isRunning && track.startTime !== null) {
      const currentElapsed = networkManager.now() - track.startTime + track.elapsedBeforeStart;
      const nextElapsed = Math.max(0, Math.round(currentElapsed + deltaMs));
      networkManager.sendChronoAction({
        type: 'TIMER_START',
        trackId: track.trackId,
        startTime: networkManager.now(),
        elapsedBeforeStart: nextElapsed,
        penaltyMs: nextPenaltyMs,
        eventId: event.id
      });
    } else {
      const nextElapsed = Math.max(0, Math.round(track.elapsedBeforeStart + deltaMs));
      networkManager.sendChronoAction({
        type: 'TIMER_STOP',
        trackId: track.trackId,
        elapsed: nextElapsed,
        penaltyMs: nextPenaltyMs,
        eventId: event.id
      });
    }
    showToast(`Piste ${track.trackId} : ${deltaMs > 0 ? '+10 s' : '-10 s'}`, 'info');
  };

  const handleSaveTrackScore = async (track: TrackState) => {
    if (!track.participantId || track.participantId === 'autre-evenement') return;
    const rawElapsed =
      track.isRunning && track.startTime !== null
        ? networkManager.now() - track.startTime + track.elapsedBeforeStart
        : track.elapsedBeforeStart;
    const finalTime = Math.round(rawElapsed);
    if (finalTime <= 0) {
      showToast("Démarrez d'abord le chronomètre avant de valider.", 'warning');
      return;
    }
    const existing =
      (await db.participants.get(track.participantId)) ||
      participants.find((p) => p.id === track.participantId);
    if (!existing) return;

    const cleanTime = clampValidTimeMs(finalTime);
    const updated: Participant = {
      ...existing,
      timeMs: cleanTime,
      extraData: {
        ...(existing.extraData || {}),
        penaltyMs: track.penaltyMs ?? 0
      }
    };
    await networkManager.writeToDatabase('participants', 'put', updated);
    setParticipants((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId: track.trackId,
      participantId: null,
      participantName: null,
      eventId: event.id
    });
    showToast(`Temps enregistré pour ${updated.name} : ${formatTime(cleanTime)}`, 'success');
    await loadData();
  };

  const handleSaveParticipantTime = async (
    participantId: string,
    newTimeMs: number,
    nextPenaltyMs: number
  ) => {
    const existing =
      (await db.participants.get(participantId)) ||
      participants.find((p) => p.id === participantId);
    if (!existing) return;
    const cleanTime = clampValidTimeMs(newTimeMs);
    const updated: Participant = {
      ...existing,
      timeMs: cleanTime,
      extraData: {
        ...(existing.extraData || {}),
        penaltyMs: nextPenaltyMs
      }
    };
    await networkManager.writeToDatabase('participants', 'put', updated);
    setParticipants((prev) => prev.map((p) => (p.id === participantId ? updated : p)));
    showToast(`Temps mis à jour pour ${updated.name} : ${formatTime(cleanTime)}`, 'success');
    await loadData();
  };

  const handleClearParticipantTime = async (participantId: string) => {
    const existing =
      (await db.participants.get(participantId)) ||
      participants.find((p) => p.id === participantId);
    if (!existing) return;
    const updated: Participant = {
      ...existing,
      timeMs: null,
      extraData: {
        ...(existing.extraData || {}),
        penaltyMs: 0
      }
    };
    await networkManager.writeToDatabase('participants', 'put', updated);
    setParticipants((prev) => prev.map((p) => (p.id === participantId ? updated : p)));
    showToast(`Temps effacé pour ${updated.name}.`, 'info');
    await loadData();
  };

  const handleDeleteParticipant = async (participant: Participant, skipConfirm = false) => {
    if (!skipConfirm) {
      const confirmed = await confirmDialog({
        title: 'Supprimer ce participant ?',
        message: `${participant.name} sera retiré définitivement du concours (temps et inscription supprimés).`,
        confirmLabel: 'Supprimer',
        tone: 'destructive'
      });
      if (!confirmed) return;
    }
    const occupiedTrack = Object.values(tracks).find((tr) => tr.participantId === participant.id);
    if (occupiedTrack) {
      networkManager.sendChronoAction({ type: 'TRACK_RELEASE', trackId: occupiedTrack.trackId, eventId: event.id });
      networkManager.sendChronoAction({
        type: 'TRACK_ASSIGN',
        trackId: occupiedTrack.trackId,
        participantId: null,
        participantName: null,
        eventId: event.id
      });
    }
    await networkManager.writeToDatabase('participants', 'delete', participant.id);
    setParticipants((prev) => prev.filter((p) => p.id !== participant.id));
    if (editingParticipant?.id === participant.id) setEditingParticipant(null);
    showToast(`${participant.name} supprimé du concours.`, 'info');
    await loadData();
  };

  // --- Actions Install Fest ---
  const handleInstallStatus = async (ticket: RepairTicket, nextStatus: RepairTicket['status']) => {
    await networkManager.writeToDatabase('tickets', 'put', {
      ...ticket,
      status: nextStatus,
      updatedAt: Date.now()
    });
    await loadData();
  };

  // --- Actions Formations / Générique ---
  const togglePresence = async (att: GenericAttendee) => {
    await networkManager.writeToDatabase('attendees', 'put', {
      ...att,
      presenceConfirmed: !att.presenceConfirmed
    });
    await loadData();
  };

  // --- Rendu du bandeau KPI cliquable ---
  const renderKpiBar = () => (
    <div
      role="tablist"
      aria-label="Filtrer la vue en direct"
      className="shrink-0 grid gap-1.5 sm:gap-2 pt-2.5"
      style={{ gridTemplateColumns: `repeat(${filterTabs.length}, minmax(0, 1fr))` }}
    >
      {filterTabs.map((item) => {
        const selected = activeFilter === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => setActiveFilter(item.id)}
            className={`relative min-h-12 px-2 py-1.5 rounded-xl text-center cursor-pointer transition-colors duration-150 ${
              selected ? KPI_ACTIVE_RING[item.tone] : KPI_IDLE[item.tone]
            }`}
          >
            {holidayEnabled && <HolidaySnowCap variant="compact" />}
            <div className="font-display font-bold text-lg sm:text-xl leading-none tabular-nums">
              {item.value}
            </div>
            <div className="text-micro font-semibold leading-tight text-balance mt-0.5">{item.label}</div>
          </button>
        );
      })}
    </div>
  );

  // ============================================================================
  // 1. RÉPAROTHON DIRECT
  // ============================================================================
  if (event.type === 'reparothon') {
    const waitingTickets = tickets.filter((t) => t.status === 'en_attente');
    const doneTickets = tickets.filter((t) => ['repare', 'semi_repare', 'non_reparable', 'abandonne'].includes(t.status));
    const helpTickets = tickets.filter((t) => t.extraData?.helpRequest?.active);
    const freeTechs = technicians.filter((tc) => tc.status === 'libre');

    const renderAlertsPanel = () => (
      <div className="space-y-2.5">
        {helpTickets.length === 0 && summary.alerts.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Aucune alerte en cours"
            description="Toutes les tables tournent normalement."
          />
        ) : (
          <>
            {helpTickets.map((t) => (
              <Card key={t.id} padding="sm" variant="highlight" className="space-y-2 border-danger">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Badge tone="danger">
                      <AlertTriangle size={12} aria-hidden="true" />
                      <span>Aide demandée</span>
                    </Badge>
                    <h3 className="font-display font-bold text-sm text-app-text mt-1 truncate">
                      {t.objectName} • {t.assignedTechName || 'Table'}
                    </h3>
                    <p className="text-xs text-app-text-muted">
                      {t.extraData?.helpRequest?.reason || 'Assistance demandée par le réparateur'}
                    </p>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => void resolveHelp(t)}>
                    <Check size={14} aria-hidden="true" />
                    <span>Résolu</span>
                  </Button>
                </div>
              </Card>
            ))}

            {summary.alerts
              .filter((a) => !a.id.startsWith('help-'))
              .map((alert) => (
                <Card key={alert.id} padding="sm" className="border-warning bg-warning-soft/50">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-display font-bold text-sm text-warning block truncate">
                        {alert.label}
                      </span>
                      {alert.detail && <span className="text-xs text-app-text-muted">{alert.detail}</span>}
                    </div>
                  </div>
                </Card>
              ))}
          </>
        )}
      </div>
    );

    const renderTablesPanel = () => (
      <div className="space-y-2.5">
        {technicians.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title="Aucune table configurée"
            description="Ajoutez vos bénévoles réparateurs dans Réglages → Équipe & Tables."
          />
        ) : (
          technicians.map((tech) => {
            const activeForTech = tickets.filter(
              (t) => t.assignedTechId === tech.id && ['assigne', 'en_cours'].includes(t.status)
            );
            return (
              <Card key={tech.id} padding="sm" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    <MapPin size={14} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                    <span className="font-display font-bold text-sm text-app-text truncate">
                      {tech.tableNumber ? `Table ${tech.tableNumber} • ` : ''}
                      {tech.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge tone={activeForTech.length > 0 ? 'primary' : 'neutral'}>
                      {activeForTech.length} actif{activeForTech.length > 1 ? 's' : ''}
                    </Badge>
                    {waitingTickets.length > 0 && (
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() => setAssignTargetTech(tech)}
                        aria-label={`Assigner un appareil à ${tech.name}`}
                      >
                        <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
                        <span>Assigner</span>
                      </Button>
                    )}
                  </div>
                </div>

                {activeForTech.length === 0 ? (
                  <p className="text-xs text-app-text-muted">Table libre</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeForTech.map((t) => {
                      const startAt = t.extraData?.serviceStartedAt || t.updatedAt;
                      const mins = Math.max(0, Math.floor((now - startAt) / 60_000));
                      const tone = mins > 45 ? 'danger' : mins >= 25 ? 'warning' : 'primary';
                      return (
                        <div
                          key={t.id}
                          className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-app-text truncate">{t.objectName}</div>
                            <div className="text-micro text-app-text-muted truncate">{t.visitorName}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge tone={tone}>
                              <Clock size={11} aria-hidden="true" />
                              <span className="tabular-nums">{mins} min</span>
                            </Badge>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              className="rounded-lg"
                              onClick={() => void callTable(t)}
                              title="Appeler sur l'Écran Public"
                              aria-label={`Appeler ${t.visitorName}`}
                            >
                              <Bell size={14} aria-hidden="true" />
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="rounded-lg"
                              onClick={() => setMoveTicket(t)}
                              aria-label={`Déplacer ${t.objectName}`}
                            >
                              <ArrowLeftRight size={13} aria-hidden="true" />
                              <span className="max-sm:hidden">Déplacer</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>
    );

    const renderQueuePanel = () => (
      <div className="space-y-2.5">
        {waitingTickets.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="File d'attente vide"
            description="Aucun visiteur en attente actuellement."
            actionLabel="Inscrire un visiteur"
            onAction={() => onSwitchRole('accueil')}
          />
        ) : (
          waitingTickets.map((wt) => (
            <Card key={wt.id} padding="sm" className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {wt.extraData?.priority && <Badge tone="warning">Prioritaire</Badge>}
                  <span className="font-display font-bold text-sm text-app-text truncate">{wt.objectName}</span>
                </div>
                <span className="text-xs text-app-text-muted block truncate">{wt.visitorName}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  size="icon-sm"
                  variant={wt.extraData?.priority ? 'primary' : 'subtle'}
                  onClick={() => void togglePriority(wt)}
                  title="Basculer prioritaire"
                  aria-label={`Prioriser ${wt.objectName}`}
                >
                  <Zap size={14} aria-hidden="true" />
                </Button>
                {technicians.length > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      if (freeTechs.length === 1) void assignTicketToTech(wt, freeTechs[0]);
                      else setAssignTicket(wt);
                    }}
                  >
                    <span>Assigner</span>
                  </Button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    );

    const renderDonePanel = () => (
      <div className="space-y-2">
        {doneTickets.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title="Aucune réparation clôturée"
            description="Les bilans apparaîtront ici au fil de la journée."
          />
        ) : (
          doneTickets.map((dt) => (
            <Card key={dt.id} padding="sm" className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-display font-bold text-sm text-app-text truncate block">{dt.objectName}</span>
                <span className="text-xs text-app-text-muted truncate block">
                  {dt.visitorName} {dt.assignedTechName ? `• ${dt.assignedTechName}` : ''}
                </span>
              </div>
              <Badge tone={dt.status === 'repare' ? 'success' : dt.status === 'semi_repare' ? 'warning' : 'neutral'}>
                {dt.status.replace('_', ' ')}
              </Badge>
            </Card>
          ))
        )}
      </div>
    );

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {renderKpiBar()}

        {/* Mobile (< md) : 1 seule zone active à la fois */}
        <ScrollZone className="flex-1 min-h-0 md:hidden pt-3">
          {activeFilter === 'alerts' && renderAlertsPanel()}
          {activeFilter === 'tables' && renderTablesPanel()}
          {activeFilter === 'queue' && renderQueuePanel()}
          {activeFilter === 'done' && renderDonePanel()}
        </ScrollZone>

        {/* Tablette & PC (>= md) : 2 colonnes côte à côte (Tables + File/Alertes) */}
        <div className="hidden md:grid md:grid-cols-12 gap-4 flex-1 min-h-0">
          <div className="md:col-span-7 xl:col-span-8 flex flex-col min-h-0 gap-2">
            <h2 className="font-display font-bold text-sm text-app-text-muted shrink-0">
              {activeFilter === 'done' ? 'Appareils clôturés' : 'Carte des tables en direct'}
            </h2>
            <ScrollZone className="flex-1 min-h-0 pt-3">
              {activeFilter === 'done' ? renderDonePanel() : renderTablesPanel()}
            </ScrollZone>
          </div>
          <div className="md:col-span-5 xl:col-span-4 flex flex-col min-h-0 gap-2">
            <h2 className="font-display font-bold text-sm text-app-text-muted shrink-0">
              {helpTickets.length > 0 ? 'Alertes & File d’attente' : 'File d’attente'}
            </h2>
            <ScrollZone className="flex-1 min-h-0 pt-3">
              {helpTickets.length > 0 && <div className="mb-3">{renderAlertsPanel()}</div>}
              {renderQueuePanel()}
            </ScrollZone>
          </div>
        </div>

        {/* Modale tactile : choisir un appareil à assigner à une table */}
        <Modal
          isOpen={Boolean(assignTargetTech)}
          onClose={() => setAssignTargetTech(null)}
          title={`Assigner à ${assignTargetTech?.name || ''}`}
          icon={Wrench}
        >
          <div className="space-y-2">
            {waitingTickets.map((wt) => (
              <button
                key={wt.id}
                type="button"
                onClick={() => assignTargetTech && void assignTicketToTech(wt, assignTargetTech)}
                className="w-full p-3 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="font-display font-bold text-sm text-app-text block truncate">
                    {wt.objectName}
                  </span>
                  <span className="text-xs text-app-text-muted block truncate">{wt.visitorName}</span>
                </div>
                {wt.extraData?.priority && <Badge tone="warning">Prioritaire</Badge>}
              </button>
            ))}
          </div>
        </Modal>

        {/* Modale tactile : déplacer un appareil ou assigner depuis la file */}
        <Modal
          isOpen={Boolean(moveTicket || assignTicket)}
          onClose={() => {
            setMoveTicket(null);
            setAssignTicket(null);
          }}
          title={moveTicket ? `Déplacer ${moveTicket.objectName}` : `Assigner ${assignTicket?.objectName || ''}`}
          icon={ArrowLeftRight}
        >
          <div className="space-y-2">
            {technicians
              .filter((tc) => tc.id !== moveTicket?.assignedTechId)
              .map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => {
                    const t = moveTicket || assignTicket;
                    if (t) void assignTicketToTech(t, tc);
                  }}
                  className="w-full p-3 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-display font-bold text-sm text-app-text">
                    {tc.tableNumber ? `Table ${tc.tableNumber} • ` : ''}
                    {tc.name}
                  </span>
                  <Badge tone={tc.status === 'libre' ? 'success' : 'neutral'}>{tc.status}</Badge>
                </button>
              ))}
          </div>
        </Modal>
      </div>
    );
  }

  // ============================================================================
  // 2. KIOSQUE-CONCOURS DIRECT
  // ============================================================================
  if (event.type === 'kiosque_concours') {
    const allTracksList = Object.values(tracks).sort((a, b) => a.trackId - b.trackId);
    const activeTracks = allTracksList.filter(
      (tr) => Boolean(tr.participantId && tr.participantId !== 'autre-evenement')
    );
    const onTrackIds = new Set(activeTracks.map((tr) => tr.participantId).filter(Boolean));
    const waitingParticipants = participants.filter((p) => !hasValidTime(p) && !onTrackIds.has(p.id));
    const rankedParticipants = getRankedParticipants(participants);
    const prizes = getContestPrizes(event);
    const draws = getRaffleDraws(event);
    const visibleDraws = getVisibleRaffleDraws(draws, raffle);
    const eligible = getEligibleParticipants(participants, draws);

    const renderWaitingPanel = () => (
      <div className="space-y-3">
        <Card padding="md" className="space-y-3" data-testid="admin-register-waiting-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus size={17} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <h3 className="font-display font-bold text-sm sm:text-base text-app-text">
                Inscrire un joueur en attente
              </h3>
            </div>
            {isAdminRegisterOpen ? (
              <button
                type="button"
                onClick={() => {
                  setAdminContactErrors({});
                  setIsAdminRegisterOpen(false);
                }}
                aria-label="Fermer le formulaire d'inscription"
                className="w-8 h-8 rounded-full bg-app-surface-subtle border border-app-card-border text-app-text-muted hover:text-app-text flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setAdminContactErrors({});
                  setIsAdminRegisterOpen(true);
                }}
              >
                <UserPlus size={14} aria-hidden="true" />
                <span>Inscrire un joueur</span>
              </Button>
            )}
          </div>

          {!isAdminRegisterOpen && (
            <p className="text-xs text-app-text-muted">
              Ajoutez un participant directement dans la file d&apos;attente depuis la console ou utilisez une tablette Kiosque.
            </p>
          )}

          {isAdminRegisterOpen && (
            <form
              id="admin-waiting-register-form"
              onSubmit={handleRegisterWaitingParticipant}
              className="pt-2 border-t border-app-card-border space-y-3"
              noValidate
            >
              <ContactForm
                idPrefix="admin-waiting"
                mode="contest"
                stepped
                resetKey={adminFormResetKey}
                value={adminContactDraft}
                onChange={(next) => {
                  setAdminContactDraft(next);
                  setAdminContactErrors({});
                }}
                errors={adminContactErrors}
                onStepBackFromFirst={() => {
                  setAdminContactErrors({});
                  setIsAdminRegisterOpen(false);
                }}
                firstStepBackLabel="Annuler"
                renderSubmitActions={() => (
                  <Button variant="primary" size="md" type="submit">
                    <UserPlus size={15} aria-hidden="true" />
                    <span>Inscrire en attente</span>
                  </Button>
                )}
              />
            </form>
          )}
        </Card>

        {waitingParticipants.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Aucun joueur en attente"
            description="Les joueurs inscrits par la tablette kiosque ou la carte ci-dessus apparaîtront ici."
          />
        ) : (
          <div className="space-y-2">
            {waitingParticipants.map((p) => (
              <Card key={p.id} padding="sm" className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Badge tone="neutral">En attente</Badge>
                    <span className="font-display font-bold text-sm text-app-text truncate">{p.name}</span>
                  </div>
                  <span className="text-micro text-app-text-muted block mt-0.5">
                    {p.postalCode || p.email || 'Inscrit au kiosque'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    size="icon-sm"
                    variant="subtle"
                    onClick={() => setEditingParticipant(p)}
                    aria-label={`Modifier le temps de ${p.name}`}
                    title="Saisir un temps"
                  >
                    <Edit3 size={14} aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => void handleDeleteParticipant(p)}
                    aria-label={`Supprimer ${p.name}`}
                    title="Supprimer ce participant"
                    className="text-app-text-muted hover:text-danger"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const free = allTracksList.find((tr) => !tr.participantId && !tr.ownerJudgeId);
                      if (!free) {
                        showToast('Toutes les pistes sont occupées.', 'warning');
                        return;
                      }
                      handleAssignToTrack(free.trackId, p, true);
                    }}
                  >
                    <Timer size={14} aria-hidden="true" />
                    <span>Sur piste</span>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    );

    const renderTracksPanel = () => (
      <div className="space-y-3">
        {activeTracks.length === 0 ? (
          <EmptyState
            icon={Timer}
            title="Aucun joueur en cours"
            description="Placez un joueur en attente sur une piste ou démarrez un défi depuis le poste Juge."
            actionLabel="Voir les joueurs en attente"
            onAction={() => setActiveFilter('queue')}
          />
        ) : (
          activeTracks.map((tr) => (
            <TrackLiveCard
              key={tr.trackId}
              track={tr}
              onStartPause={handleTrackStartPause}
              onRelease={handleTrackRelease}
              onAdjustTime={handleTrackAdjustTime}
              onSaveTrack={(t) => void handleSaveTrackScore(t)}
            />
          ))
        )}
      </div>
    );

    const renderRankedPanel = () => (
      <div className="space-y-2.5">
        {rankedParticipants.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="Aucun chrono enregistré"
            description="Le classement complet s'affichera ici dès le premier passage."
          />
        ) : (
          rankedParticipants.map((p, idx) => {
            const penaltyMs = getParticipantPenaltyMs(p);
            const penaltyLabel = formatPenaltyLabel(penaltyMs);
            return (
              <Card key={p.id} padding="sm" className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Badge tone={idx === 0 ? 'primary' : 'neutral'}>#{idx + 1}</Badge>
                  <span className="font-display font-bold text-sm text-app-text truncate">{p.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {penaltyLabel && (
                    <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
                      {penaltyLabel}
                    </Badge>
                  )}
                  <span className="font-mono font-bold text-sm tabular-nums text-app-primary-ink">
                    {formatTime(p.timeMs!)}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="subtle"
                    onClick={() => setEditingParticipant(p)}
                    aria-label={`Modifier le temps de ${p.name}`}
                    title="Modifier le temps"
                  >
                    <Edit3 size={14} aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => void handleDeleteParticipant(p)}
                    aria-label={`Supprimer ${p.name}`}
                    title="Supprimer ce participant"
                    className="text-app-text-muted hover:text-danger"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </div>
    );

    const renderRafflePanel = () => (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Card padding="md" className="lg:col-span-5 space-y-3" data-testid="admin-raffle-prize-card">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-app-primary-ink">
              <Gift size={16} aria-hidden="true" />
              <span>Prix du tirage au sort</span>
            </span>
            <div className="flex items-center gap-1.5">
              <Badge tone="primary">Prix de participation</Badge>
              {prizes.raffle.value && <Badge tone="success">{prizes.raffle.value}</Badge>}
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-app-surface-subtle border border-app-card-border p-2 flex items-center justify-center shrink-0 overflow-hidden">
              <PrizeImage src={prizes.raffle.image} alt={prizes.raffle.title} kind="raffle" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="font-display font-bold text-base sm:text-lg text-app-text leading-snug">
                {prizes.raffle.title}
              </h3>
              {prizes.raffle.description && (
                <p className="text-xs text-app-text-muted leading-relaxed">
                  {prizes.raffle.description}
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card padding="md" className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base text-app-text">Grand Tirage</h3>
              <p className="text-xs text-app-text-muted">
                {eligible.length} participant{eligible.length > 1 ? 's' : ''} éligible{eligible.length > 1 ? 's' : ''}
              </p>
            </div>
            {raffle.status === 'idle' && (
              <Button
                variant="primary"
                size="md"
                disabled={eligible.length === 0}
                onClick={() => void handleLaunchRaffle(false)}
              >
                <Ticket size={15} aria-hidden="true" />
                <span>Lancer le tirage</span>
              </Button>
            )}
          </div>

          {raffle.status !== 'idle' && (
            <div className="space-y-3">
              <RaffleSpinner
                compact
                readOnly
                state={raffle}
                participants={participants}
                candidates={eligible}
                onStartRaffle={() => void handleLaunchRaffle(false)}
                onResetRaffle={handleResetRaffle}
              />
              {raffle.status === 'celebrating' ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={eligible.length === 0}
                    onClick={() => void handleLaunchRaffle(true)}
                  >
                    Absent ? Retirer un autre nom
                  </Button>
                  <Button
                    variant="subtle"
                    size="sm"
                    onClick={handleResetRaffle}
                  >
                    Fermer le tirage
                  </Button>
                </div>
              ) : (
                <div className="flex justify-end">
                  <Button variant="ghost" size="sm" onClick={handleResetRaffle}>
                    Fermer le tirage
                  </Button>
                </div>
              )}
            </div>
          )}

          {visibleDraws.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-app-card-border">
              <span className="text-xs font-semibold text-app-text-muted">Gagnants récents</span>
              {[...visibleDraws].reverse().map((d, i) => (
                <div
                  key={`${d.participantId}-${d.at}-${i}`}
                  className="px-3 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-2"
                >
                  <span className="font-display font-bold text-sm text-app-text truncate">{d.name}</span>
                  <Badge tone={d.status === 'gagnant' ? 'success' : 'neutral'}>{d.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {renderKpiBar()}

        <ScrollZone className="flex-1 min-h-0 pt-3">
          <div className="w-full max-w-4xl mx-auto pb-2">
            {activeFilter === 'queue' && renderWaitingPanel()}
            {activeFilter === 'tracks' && renderTracksPanel()}
            {activeFilter === 'ranked' && renderRankedPanel()}
            {activeFilter === 'tirage' && renderRafflePanel()}
          </div>
        </ScrollZone>

        <ParticipantTimeModal
          participant={editingParticipant}
          onClose={() => setEditingParticipant(null)}
          onSave={handleSaveParticipantTime}
          onClear={handleClearParticipantTime}
          onDelete={(participantId) => {
            const target = participants.find((p) => p.id === participantId);
            return target ? handleDeleteParticipant(target, true) : Promise.resolve();
          }}
        />
      </div>
    );
  }

  // ============================================================================
  // 3. INSTALL FEST LINUX DIRECT
  // ============================================================================
  if (event.type === 'install_fest_linux') {
    const active = tickets.filter(isInstallActive);
    const done = tickets.filter(isInstallDone);
    const waiting = tickets.filter((t) => !isInstallActive(t) && !isInstallDone(t) && !isInstallFailed(t));
    const freeTechs = technicians.filter(
      (tc) => tc.status !== 'en_pause' && active.filter((t) => t.assignedTechId === tc.id).length < MAX_COMPUTERS_PER_VOLUNTEER
    );

    const renderActiveInstall = () => (
      <div className="space-y-2">
        {active.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Aucune installation en cours" description="Assignez un ordinateur depuis la file d’attente." />
        ) : (
          active.map((t) => (
            <Card key={t.id} padding="sm" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-display font-bold text-sm text-app-text block truncate">{t.visitorName}</span>
                  <span className="text-xs text-app-text-muted block truncate">
                    {t.objectName} • {t.extraData?.distro || 'Linux'} {t.assignedTechName ? `(${t.assignedTechName})` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button size="sm" variant="primary" onClick={() => void handleInstallStatus(t, 'repare')}>
                    <Check size={14} aria-hidden="true" />
                    <span>Réussi</span>
                  </Button>
                  <Button size="icon-sm" variant="danger" onClick={() => void handleInstallStatus(t, 'non_reparable')} aria-label="Marquer en échec">
                    <XCircle size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    );

    const renderQueueInstall = () => (
      <div className="space-y-2">
        {waiting.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Aucun visiteur en attente"
            description="Ouvrez le poste Accueil pour inscrire un participant."
            actionLabel="Ouvrir Accueil"
            onAction={() => onSwitchRole('accueil')}
          />
        ) : (
          waiting.map((t) => (
            <Card key={t.id} padding="sm" className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-display font-bold text-sm text-app-text block truncate">{t.visitorName}</span>
                <span className="text-xs text-app-text-muted block truncate">
                  {t.objectName} • {t.extraData?.distro || 'Linux'}
                </span>
              </div>
              {freeTechs.length > 0 && (
                <Button size="sm" variant="primary" onClick={() => void assignTicketToTech(t, freeTechs[0])}>
                  <span>Démarrer</span>
                </Button>
              )}
            </Card>
          ))
        )}
      </div>
    );

    const renderTechsInstall = () => (
      <div className="space-y-2">
        {technicians.map((tc) => {
          const load = active.filter((t) => t.assignedTechId === tc.id).length;
          return (
            <Card key={tc.id} padding="sm" className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-sm text-app-text truncate">{tc.name}</span>
              <Badge tone={load >= MAX_COMPUTERS_PER_VOLUNTEER ? 'warning' : 'success'}>
                {load}/{MAX_COMPUTERS_PER_VOLUNTEER} postes
              </Badge>
            </Card>
          );
        })}
      </div>
    );

    const renderDoneInstall = () => (
      <div className="space-y-2">
        {done.map((t) => (
          <Card key={t.id} padding="sm" className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-sm text-app-text truncate">{t.visitorName}</span>
            <Badge tone="success">{t.extraData?.distro || 'Installé'}</Badge>
          </Card>
        ))}
      </div>
    );

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-3">
        {renderKpiBar()}
        <ScrollZone className="flex-1 min-h-0 md:hidden pt-3">
          {activeFilter === 'active' && renderActiveInstall()}
          {activeFilter === 'queue' && renderQueueInstall()}
          {activeFilter === 'techs' && renderTechsInstall()}
          {activeFilter === 'done' && renderDoneInstall()}
        </ScrollZone>
        <div className="hidden md:grid md:grid-cols-12 gap-4 flex-1 min-h-0">
          <div className="md:col-span-7 flex flex-col min-h-0 gap-2">
            <h2 className="font-display font-bold text-sm text-app-text-muted shrink-0">Installations en cours</h2>
            <ScrollZone className="flex-1 min-h-0 pt-3">{renderActiveInstall()}</ScrollZone>
          </div>
          <div className="md:col-span-5 flex flex-col min-h-0 gap-2">
            <h2 className="font-display font-bold text-sm text-app-text-muted shrink-0">File & Bénévoles</h2>
            <ScrollZone className="flex-1 min-h-0 pt-3">
              <div className="space-y-4">
                {renderQueueInstall()}
                {technicians.length > 0 && renderTechsInstall()}
              </div>
            </ScrollZone>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 4. FORMATIONS / FRESQUE / CONFÉRENCE / COMMUNAUTÉ DIRECT
  // ============================================================================
  const filteredAttendees =
    activeFilter === 'present'
      ? attendees.filter((a) => a.presenceConfirmed)
      : activeFilter === 'help'
        ? attendees.filter((a) => a.extraData?.progression?.coachStatus === 'a_aider')
        : activeFilter === 'evaluated'
          ? attendees.filter((a) => a.feedbackScore !== undefined || Boolean(a.extraData?.progression?.levelAfter))
          : attendees;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {renderKpiBar()}
      <ScrollZone className="flex-1 min-h-0 pt-3">
        {filteredAttendees.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="Aucun participant dans cette vue"
            description="Inscrivez les participants ou passez en mode Formateur / Accueil."
            actionLabel="Ouvrir Formateur"
            onAction={() => onSwitchRole('formateur')}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pb-2">
            {filteredAttendees.map((att) => {
              const coachStatus = att.extraData?.progression?.coachStatus;
              return (
                <Card key={att.id} padding="sm" className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-bold text-sm text-app-text truncate">{att.name}</span>
                      {coachStatus === 'a_aider' && <Badge tone="warning">À aider</Badge>}
                    </div>
                    <span className="text-micro text-app-text-muted truncate block">
                      {att.email || (att.presenceConfirmed ? 'Présent confirmé' : 'Inscrit')}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant={att.presenceConfirmed ? 'primary' : 'subtle'}
                    onClick={() => void togglePresence(att)}
                  >
                    <UserCheck size={14} aria-hidden="true" />
                    <span>{att.presenceConfirmed ? 'Présent' : 'Valider'}</span>
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </ScrollZone>
    </div>
  );
}
