import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  UserPlus,
  Play,
  Square,
  Trophy,
  Gift,
  RotateCcw,
  Users,
  Timer,
  Check,
  X,
  Edit3,
  MinusCircle,
  PlusCircle,
  Search,
  Medal,
  Crown,
  Save,
  ArrowRight
} from 'lucide-react';
import type { EventSettings, Participant, TrackState } from '../../../types';
import type { ContestPrizes } from '../../../utils/prizes';
import { formatTime } from '../../shared/Stopwatch';
import { useTrackElapsed } from '../../../hooks/useTrackElapsed';
import { buildRankMap, compareByRank, getRankedParticipants, hasValidTime } from '../../../utils/ranking';
import {
  MIN_VALID_TIME_MS,
  PENALTY_STEP_MS,
  formatPenaltyLabel,
  getParticipantPenaltyMs
} from '../../../utils/time';
import { networkManager } from '../../../network';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import EmptyState from '../../shared/EmptyState';
import KpiFilterBar from '../../shared/KpiFilterBar';
import ParticipantTimeModal from '../../shared/ParticipantTimeModal';
import ContactForm, { type ContactFormHandle, type ContactFormStepState } from '../../shared/ContactForm';
import ScrollZone from '../../shared/ScrollZone';
import { fieldInputClass } from '../../shared/TextField';
import { showToast } from '../../shared/Toast';
import {
  ContactDraft,
  ContactErrors,
  buildContactInfo,
  emptyContactDraft,
  firstContactError,
  fullName,
  validateContact
} from '../../../utils/contact';

interface CompletedChallengeResult {
  trackId: number;
  participantId: string;
  participantName: string;
  elapsedMs: number;
  previousBestMs: number | null;
  savedBestMs: number;
  improvedPersonalBest: boolean;
  rank: number;
  totalRanked: number;
}

interface JudgeTrackCardProps {
  slotLabel: string;
  track: TrackState;
  isSaved: boolean;
  compactSideBySide: boolean;
  onStartSingle: (track: TrackState) => void;
  onPauseTrack: (track: TrackState) => void;
  onResumeTrack: (track: TrackState) => void;
  onSaveTrackTime: (track: TrackState) => void;
  onAdjustTrackTime: (track: TrackState, deltaMs: number) => void;
  onRelease: (trackId: number) => void;
}

function JudgeTrackCard({
  slotLabel,
  track,
  isSaved,
  compactSideBySide,
  onStartSingle,
  onPauseTrack,
  onResumeTrack,
  onSaveTrackTime,
  onAdjustTrackTime,
  onRelease
}: JudgeTrackCardProps) {
  const elapsed = useTrackElapsed(track);
  const penaltyMs = track.penaltyMs ?? 0;
  const penaltyLabel = formatPenaltyLabel(penaltyMs);
  const isPaused = !track.isRunning && elapsed > 0 && !isSaved;
  const isReady = !track.isRunning && elapsed === 0 && !isSaved;

  return (
    <Card
      variant="highlight"
      padding="md"
      className={`${compactSideBySide ? 'p-2.5 sm:p-4 gap-2 sm:gap-3' : 'gap-3'} court:p-3 flex flex-col justify-between court:gap-2 shadow-sm min-w-0`}
    >
      <div className="flex items-start justify-between gap-1.5 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-micro font-bold text-app-primary-ink">
              {slotLabel} • Piste {track.trackId}
            </span>
            {!isSaved && penaltyLabel && (
              <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
                {penaltyLabel}
              </Badge>
            )}
          </div>
          <h3
            className={`${
              compactSideBySide ? 'text-base sm:text-xl' : 'text-lg sm:text-xl'
            } court:text-base font-display font-bold text-app-text truncate`}
          >
            {track.participantName}
          </h3>
        </div>
        {isReady && (
          <Button
            size="icon-sm"
            variant="subtle"
            onClick={() => onRelease(track.trackId)}
            aria-label={`Retirer ${track.participantName}`}
            title="Retirer ce joueur de la manche"
            className="shrink-0"
          >
            <X size={15} aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className={`${compactSideBySide ? 'py-2 px-1.5 sm:py-3 sm:px-3' : 'py-3 px-3'} court:py-2 rounded-xl bg-app-input border border-app-card-border text-center`}>
        <span
          className={`font-mono ${
            compactSideBySide ? 'text-xl sm:text-4xl' : 'text-3xl sm:text-5xl'
          } court:text-3xl font-black tracking-wide text-app-text tabular-nums`}
        >
          {formatTime(elapsed)}
        </span>
      </div>

      {(track.isRunning || isPaused) && (
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
          <Button
            size="sm"
            variant="subtle"
            onClick={() => onAdjustTrackTime(track, -PENALTY_STEP_MS)}
            className="min-h-10 court:min-h-9 px-1.5 sm:px-3 gap-1 whitespace-nowrap"
            aria-label={`Retirer 10 secondes à ${track.participantName || 'ce joueur'}`}
          >
            <MinusCircle size={14} className="text-success shrink-0" aria-hidden="true" />
            <span>-10 s</span>
          </Button>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => onAdjustTrackTime(track, PENALTY_STEP_MS)}
            className="min-h-10 court:min-h-9 px-1.5 sm:px-3 gap-1 whitespace-nowrap"
            aria-label={`Ajouter 10 secondes à ${track.participantName || 'ce joueur'}`}
          >
            <PlusCircle size={14} className="text-warning shrink-0" aria-hidden="true" />
            <span>+10 s</span>
          </Button>
        </div>
      )}

      {isReady && (
        <Button
          variant="primary"
          size="sm"
          onClick={() => onStartSingle(track)}
          className="w-full min-h-10 px-2 sm:px-3 font-bold"
          aria-label={`Démarrer le chronomètre de ${track.participantName || 'ce joueur'}`}
        >
          <Play size={14} fill="currentColor" className="shrink-0" aria-hidden="true" />
          <span>Démarrer le chronomètre</span>
        </Button>
      )}

      {track.isRunning && (
        <Button
          variant="danger"
          size="lg"
          onClick={() => onPauseTrack(track)}
          className="w-full min-h-12 sm:min-h-14 court:min-h-11 px-2 sm:px-4 font-bold overflow-hidden"
          aria-label={`Arrêter ${track.participantName || 'ce joueur'}`}
        >
          <Square size={16} fill="currentColor" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">Arrêter {track.participantName}</span>
        </Button>
      )}

      {isPaused && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => onResumeTrack(track)}
            className="w-full min-h-11 px-2 sm:px-3 font-bold"
            aria-label={`Reprendre le chronomètre de ${track.participantName || 'ce joueur'}`}
          >
            <Play size={14} fill="currentColor" className="shrink-0 text-app-primary-ink" aria-hidden="true" />
            <span>Reprendre</span>
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => onSaveTrackTime(track)}
            className="w-full min-h-11 px-2 sm:px-3 font-bold"
            aria-label={`Enregistrer le temps de ${track.participantName || 'ce joueur'}`}
          >
            <Save size={14} className="shrink-0" aria-hidden="true" />
            <span>Enregistrer le temps</span>
          </Button>
        </div>
      )}

      {isSaved && (
        <Badge tone="success" className="w-full justify-center py-1.5">
          Temps enregistré
        </Badge>
      )}
    </Card>
  );
}

function OtherJudgeTrackCard({
  track,
  canRemove = false,
  onRemove
}: {
  track: TrackState;
  canRemove?: boolean;
  onRemove?: (trackId: number) => void;
}) {
  const elapsed = useTrackElapsed(track);
  const statusTone = track.isRunning ? 'primary' : elapsed > 0 ? 'success' : 'neutral';
  const statusLabel = track.isRunning ? 'En cours' : elapsed > 0 ? 'Arrêté' : 'Prêt';

  return (
    <Card padding="sm" className="border border-app-card-border bg-app-surface-subtle/85 flex items-center justify-between gap-2 min-w-0">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge tone={statusTone}>{statusLabel}</Badge>
          <span className="text-micro text-app-text-muted truncate">
            {track.judgeName ? `Avec ${track.judgeName}` : 'Autre animateur'} • Piste {track.trackId}
          </span>
        </div>
        <p className="font-display font-bold text-sm text-app-text truncate">
          {track.participantName}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="px-2.5 py-1.5 rounded-xl bg-app-input border border-app-card-border shrink-0">
          <span className="font-mono font-black text-base sm:text-lg text-app-text tabular-nums">
            {formatTime(elapsed)}
          </span>
        </div>
        {canRemove && onRemove && (
          <button
            type="button"
            onClick={() => onRemove(track.trackId)}
            aria-label={`Retirer ${track.participantName || 'ce joueur'} de la liste`}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-app-text-muted hover:text-app-text hover:bg-app-input cursor-pointer shrink-0"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </Card>
  );
}

// Un juge contrôle 2 joueurs au plus : il réserve donc 2 pistes
export const MAX_TRACKS_PER_JUDGE = 2;

interface JudgeConcoursCockpitProps {
  event: EventSettings;
  participants: Participant[];
  tracks: Record<number, TrackState>;
  prizes: ContestPrizes;
  judgeId: string;
  judgeName: string;
  activeTab?: 'pistes' | 'participants';
  onSaveTimeForParticipant: (participantId: string, timeMs: number, penaltyMs?: number) => Promise<void>;
  onUpdateParticipantTime: (participantId: string, newTimeMs: number, nextPenaltyMs: number) => Promise<void>;
}

export default function JudgeConcoursCockpit({
  event,
  participants,
  tracks,
  prizes,
  judgeId,
  judgeName,
  activeTab = 'pistes',
  onSaveTimeForParticipant,
  onUpdateParticipantTime
}: JudgeConcoursCockpitProps) {
  const [registerPanelMode, setRegisterPanelMode] = useState<'new' | 'replay' | null>(null);
  const [registerTargetSlot, setRegisterTargetSlot] = useState<0 | 1 | null>(null);
  const [slotIds, setSlotIds] = useState<[number | null, number | null]>([null, null]);
  const [replaySearch, setReplaySearch] = useState('');
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [participantFilter, setParticipantFilter] = useState<'all' | 'ranked' | 'waiting'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [contactDraft, setContactDraft] = useState<ContactDraft>(() => emptyContactDraft('contest'));
  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  const [formResetKey, setFormResetKey] = useState(0);
  const contactFormRef = useRef<ContactFormHandle>(null);
  const [contactStepState, setContactStepState] = useState<ContactFormStepState>({
    activeStep: 'identity',
    isFirstStep: true,
    isFinalStep: false,
    stepIndex: 0,
    totalSteps: 4
  });
  const [joinedTrackIds, setJoinedTrackIds] = useState<number[]>([]);
  const [watchedOtherTrackIds, setWatchedOtherTrackIds] = useState<number[]>([]);
  const [savedTrackIds, setSavedTrackIds] = useState<number[]>([]);
  const [results, setResults] = useState<CompletedChallengeResult[]>([]);

  // Pistes réservées à CE juge par le PC hôte (plan v1.9, étape 4) : personne d'autre ne peut y placer un joueur
  const ownedTracks = useMemo(
    () =>
      Object.values(tracks)
        .filter((t) => t.ownerJudgeId === judgeId)
        .sort((a, b) => a.trackId - b.trackId),
    [tracks, judgeId]
  );

  // Réserver automatiquement 2 pistes libres (2 joueurs maximum devant un juge) ; le PC tranche en cas de course
  const lastClaimAt = useRef(0);
  const [claimRetryTick, setClaimRetryTick] = useState(0);

  const getMergedTrackList = (): TrackState[] => {
    const byId = new Map<number, TrackState>();
    Object.values(networkManager.tracksState).forEach((t) => {
      if (t) byId.set(t.trackId, t);
    });
    Object.values(tracks).forEach((t) => {
      if (!t) return;
      const raw = byId.get(t.trackId);
      if (t.ownerJudgeId === 'autre-evenement') {
        byId.set(t.trackId, { ...t });
      } else if (!raw) {
        byId.set(t.trackId, t);
      }
    });
    return Array.from(byId.values()).sort((a, b) => a.trackId - b.trackId);
  };

  const claimFreeTracks = (needed: number): number[] => {
    if (needed <= 0) return [];
    const merged = getMergedTrackList();
    let libres = merged
      .filter((t) => !t.ownerJudgeId && !t.participantId)
      .slice(0, needed)
      .map((t) => t.trackId);

    // Dernier recours : si les 10 pistes semblent toutes réservées, demander au PC hôte le recyclage des pistes vides inactives
    if (libres.length === 0) {
      libres = merged
        .filter((t) => !t.participantId && !t.isRunning && t.ownerJudgeId !== 'autre-evenement')
        .slice(0, needed)
        .map((t) => t.trackId);
    }

    if (libres.length === 0) return [];
    lastClaimAt.current = Date.now();
    networkManager.sendChronoAction({ type: 'JUDGE_CLAIM', judgeId, judgeName, trackIds: libres });
    return libres;
  };

  useEffect(() => {
    if (ownedTracks.length >= MAX_TRACKS_PER_JUDGE) return;
    const elapsed = Date.now() - lastClaimAt.current;
    if (elapsed < 3000) {
      const timer = window.setTimeout(() => setClaimRetryTick((n) => n + 1), Math.max(50, 3000 - elapsed));
      return () => window.clearTimeout(timer);
    }
    claimFreeTracks(MAX_TRACKS_PER_JUDGE - ownedTracks.length);
  }, [tracks, ownedTracks.length, judgeId, judgeName, claimRetryTick]);

  // Refus du PC hôte : relancer immédiatement la réservation si JUDGE_CLAIM échoue, ou prévenir le juge
  useEffect(() => {
    const previous = networkManager.onChronoRejected;
    networkManager.onChronoRejected = (info) => {
      if (info.actionType === 'JUDGE_CLAIM') {
        lastClaimAt.current = 0;
        setClaimRetryTick((n) => n + 1);
        return;
      }
      showToast(
        info.trackId ? `Piste ${info.trackId} déjà prise. Recommencez.` : 'Action refusée par le PC hôte. Recommencez.',
        'warning'
      );
    };
    return () => {
      networkManager.onChronoRejected = previous;
    };
  }, []);

  // Nettoyer les pistes d'autres animateurs qui ont été libérées
  useEffect(() => {
    setWatchedOtherTrackIds((prev) => {
      const next = prev.filter((id) => {
        const t = tracks[id];
        return t && t.participantId && t.eventId === event.id && t.judgeId !== judgeId;
      });
      return next.length === prev.length ? prev : next;
    });
    setJoinedTrackIds((prev) => {
      const next = prev.filter((id) => {
        const t = tracks[id];
        return t && t.participantId && t.eventId === event.id && t.judgeId !== judgeId && !t.isRunning && t.elapsedBeforeStart === 0;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [tracks, event.id, judgeId]);

  // Pistes contrôlées par CET animateur juge (max 2 joueurs à la fois), réparties dans 2 cases fixes
  const myTracks = useMemo(
    () =>
      Object.values(tracks)
        .filter((t) => t.participantId && t.eventId === event.id && t.judgeId === judgeId)
        .sort((a, b) => a.trackId - b.trackId)
        .slice(0, 2),
    [tracks, event.id, judgeId]
  );

  const myTrackById = useMemo(() => {
    const map = new Map<number, TrackState>();
    myTracks.forEach((t) => map.set(t.trackId, t));
    return map;
  }, [myTracks]);

  const resolvedSlots = useMemo<[TrackState | null, TrackState | null]>(() => {
    let s0 = slotIds[0] !== null ? myTrackById.get(slotIds[0]) ?? null : null;
    let s1 = slotIds[1] !== null ? myTrackById.get(slotIds[1]) ?? null : null;
    const used = new Set<number>();
    if (s0) used.add(s0.trackId);
    if (s1) used.add(s1.trackId);
    for (const t of myTracks) {
      if (used.has(t.trackId)) continue;
      if (!s0) s0 = t;
      else if (!s1) s1 = t;
      used.add(t.trackId);
    }
    return [s0, s1];
  }, [myTracks, myTrackById, slotIds]);

  const [slot0Track, slot1Track] = resolvedSlots;

  // Synchroniser les identifiants de cases fixes dès qu'une piste arrive ou est libérée (sans décaler Joueur 2 vers Case 1)
  useEffect(() => {
    setSlotIds((prev) => {
      let next0 = prev[0] !== null && myTrackById.has(prev[0]) ? prev[0] : null;
      let next1 = prev[1] !== null && myTrackById.has(prev[1]) ? prev[1] : null;
      const used = new Set<number>();
      if (next0 !== null) used.add(next0);
      if (next1 !== null) used.add(next1);
      for (const t of myTracks) {
        if (used.has(t.trackId)) continue;
        if (next0 === null) next0 = t.trackId;
        else if (next1 === null) next1 = t.trackId;
        used.add(t.trackId);
      }
      if (next0 === prev[0] && next1 === prev[1]) return prev;
      return [next0, next1];
    });
  }, [myTracks, myTrackById]);

  // Bassin des autres joueurs prêts chez d'autres animateurs (départ commun)
  const otherReadyTracks = useMemo(
    () =>
      Object.values(tracks)
        .filter(
          (t) =>
            t.participantId &&
            t.eventId === event.id &&
            t.judgeId !== judgeId &&
            !t.isRunning &&
            t.elapsedBeforeStart === 0
        )
        .sort((a, b) => a.trackId - b.trackId),
    [tracks, event.id, judgeId]
  );

  // Pistes d'autres animateurs affichées en lecture seule juste en dessous de mes joueurs
  const watchedOtherTracks = useMemo(() => {
    const ids = new Set([...joinedTrackIds, ...watchedOtherTrackIds]);
    return Object.values(tracks)
      .filter((t) => ids.has(t.trackId) && t.participantId && t.eventId === event.id && t.judgeId !== judgeId)
      .sort((a, b) => a.trackId - b.trackId);
  }, [tracks, joinedTrackIds, watchedOtherTrackIds, event.id, judgeId]);

  // Bassin des participants inscrits disponibles : uniquement les participants EN ATTENTE (jamais déjà classés)
  const activeTrackParticipantIds = useMemo(
    () => new Set(Object.values(tracks).map((t) => t.participantId).filter(Boolean) as string[]),
    [tracks]
  );

  const availablePoolParticipants = useMemo(
    () => participants.filter((p) => !activeTrackParticipantIds.has(p.id) && !hasValidTime(p)),
    [participants, activeTrackParticipantIds]
  );

  // Participants ayant déjà joué et disponibles pour une nouvelle tentative
  const replayCandidates = useMemo(() => {
    const q = replaySearch.trim().toLowerCase();
    return participants
      .filter((p) => hasValidTime(p) && !activeTrackParticipantIds.has(p.id))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.postalCode || '').toLowerCase().includes(q))
      .sort(compareByRank);
  }, [participants, activeTrackParticipantIds, replaySearch]);

  const myReadyTracks = myTracks.filter((t) => !t.isRunning && t.elapsedBeforeStart === 0 && !savedTrackIds.includes(t.trackId));
  const myRunningTracks = myTracks.filter((t) => t.isRunning);
  const myPausedUnsavedTracks = myTracks.filter((t) => !t.isRunning && t.elapsedBeforeStart > 0 && !savedTrackIds.includes(t.trackId));
  const canAddMorePlayers = myTracks.length < 2 && myRunningTracks.length === 0 && results.length === 0;
  const totalCompetitorsToStart =
    myReadyTracks.length +
    otherReadyTracks.filter((t) => joinedTrackIds.includes(t.trackId)).length;
  const canShowCommonPool =
    registerPanelMode === null &&
    myRunningTracks.length === 0 &&
    myPausedUnsavedTracks.length === 0 &&
    results.length === 0 &&
    (otherReadyTracks.length > 0 || availablePoolParticipants.length > 0);
  // Afficher le gros bouton de départ commun uniquement s'il y a plusieurs participants prêts/sélectionnés
  const canLaunchCommonStart =
    registerPanelMode === null &&
    myRunningTracks.length === 0 &&
    myPausedUnsavedTracks.length === 0 &&
    results.length === 0 &&
    totalCompetitorsToStart >= 2;

  // Cherche une piste libre déjà réservée au juge, sinon déclenche une réservation synchrone à la demande
  const findFreeTrack = (): TrackState | undefined =>
    ownedTracks.find((t) => t.participantId === null) ||
    Object.values(networkManager.tracksState)
      .filter((t) => t.ownerJudgeId === judgeId && t.participantId === null)
      .sort((a, b) => a.trackId - b.trackId)[0];

  const assignToFreeTrack = (participant: Participant, preferredSlot?: 0 | 1) => {
    if (myTracks.length >= 2) {
      showToast('Vous contrôlez déjà le maximum de 2 joueurs simultanés.', 'warning');
      return false;
    }
    let free = findFreeTrack();
    if (!free) {
      const claimedIds = claimFreeTracks(MAX_TRACKS_PER_JUDGE - ownedTracks.length);
      free = findFreeTrack();
      if (!free && claimedIds.length > 0) {
        const fallback = networkManager.tracksState[claimedIds[0]];
        if (fallback && !fallback.participantId && !fallback.isRunning) {
          free = fallback;
        }
      }
    }
    if (!free) {
      showToast(
        ownedTracks.length === 0
          ? 'Réservation de vos pistes en cours auprès du PC hôte. Réessayez dans un instant.'
          : 'Vos pistes sont occupées.',
        'warning'
      );
      return false;
    }
    const targetTrackId = free.trackId;
    setSlotIds((prev) => {
      const n0 = prev[0] !== null && myTrackById.has(prev[0]) ? prev[0] : null;
      const n1 = prev[1] !== null && myTrackById.has(prev[1]) ? prev[1] : null;
      if (preferredSlot === 0 && n0 === null) return [targetTrackId, n1];
      if (preferredSlot === 1 && n1 === null) return [n0, targetTrackId];
      if (n0 === null) return [targetTrackId, n1];
      return [n0, targetTrackId];
    });
    setSavedTrackIds((prev) => prev.filter((id) => id !== targetTrackId));
    networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId: targetTrackId,
      participantId: participant.id,
      participantName: participant.name,
      eventId: event.id,
      judgeId,
      judgeName
    });
    return true;
  };

  const openRegisterPanel = (mode: 'new' | 'replay' = 'new', targetSlot?: 0 | 1) => {
    setReplaySearch('');
    setContactErrors({});
    setRegisterTargetSlot(targetSlot ?? (slot0Track === null ? 0 : 1));
    setRegisterPanelMode(mode);
  };

  const closeRegisterPanel = () => {
    setContactErrors({});
    setRegisterPanelMode(null);
    setRegisterTargetSlot(null);
  };

  // Fermer automatiquement le panneau d'inscription si la limite de joueurs est atteinte ou qu'un défi démarre
  useEffect(() => {
    if (!canAddMorePlayers && registerPanelMode !== null) {
      setRegisterPanelMode(null);
      setRegisterTargetSlot(null);
    }
  }, [canAddMorePlayers, registerPanelMode]);

  // Inscription directe du joueur assis devant le juge (pas de file d'attente intermédiaire)
  const handleRegisterAndSeat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const errors = validateContact(contactDraft, 'contest');
    setContactErrors(errors);
    const firstErr = firstContactError(errors);
    if (firstErr) {
      document.getElementById(`juge-${firstErr === 'contact' ? 'phone' : firstErr}`)?.focus();
      return;
    }
    const now = Date.now();
    const contact = buildContactInfo(contactDraft, 'contest', 'kiosque_concours', now);
    const name = fullName(contact);

    const newParticipant: Participant = {
      id: 'part-' + Math.random().toString(36).substring(2, 11),
      eventId: event.id,
      name,
      email: contact.email,
      postalCode: contact.postalCode || undefined,
      timeMs: null,
      registeredAt: now,
      extraData: {
        contact,
        ...(contact.consent.activity ? { consentContact: true, consentAt: contact.consent.activity } : {})
      }
    };

    await networkManager.writeToDatabase('participants', 'put', newParticipant);
    const targetSlot = registerTargetSlot ?? undefined;
    setContactDraft(emptyContactDraft('contest'));
    setContactErrors({});
    setFormResetKey((k) => k + 1);
    setRegisterPanelMode(null);
    setRegisterTargetSlot(null);

    if (assignToFreeTrack(newParticipant, targetSlot)) {
      showToast(`${name} est prêt devant vous !`, 'success');
    }
  };

  const handleSelectReplayParticipant = (participant: Participant) => {
    const targetSlot = registerTargetSlot ?? undefined;
    if (assignToFreeTrack(participant, targetSlot)) {
      setRegisterPanelMode(null);
      setRegisterTargetSlot(null);
      showToast(`${participant.name} est prêt pour une nouvelle tentative !`, 'success');
    }
  };

  const handleAssignWaitingParticipant = (participant: Participant) => {
    if (assignToFreeTrack(participant)) {
      showToast(`${participant.name} est prêt devant vous !`, 'success');
    }
  };

  const toggleJoinTrack = (trackId: number) => {
    setJoinedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const handleUnwatchOtherTrack = (trackId: number) => {
    setJoinedTrackIds((prev) => prev.filter((id) => id !== trackId));
    setWatchedOtherTrackIds((prev) => prev.filter((id) => id !== trackId));
  };

  const handleStartSingleTrack = (track: TrackState) => {
    if (!track.participantId) return;
    networkManager.sendChronoAction({
      type: 'TIMER_START',
      trackId: track.trackId,
      startTime: networkManager.now(),
      elapsedBeforeStart: track.elapsedBeforeStart,
      penaltyMs: track.penaltyMs ?? 0
    });
  };

  const handlePauseTrack = (track: TrackState) => {
    if (!track.participantId || !track.isRunning || track.startTime === null) return;
    const elapsedMs = Math.max(MIN_VALID_TIME_MS, Math.round(networkManager.now() - track.startTime + track.elapsedBeforeStart));
    networkManager.sendChronoAction({
      type: 'TIMER_STOP',
      trackId: track.trackId,
      elapsed: elapsedMs,
      penaltyMs: track.penaltyMs ?? 0
    });
  };

  const handleResumeTrack = (track: TrackState) => {
    if (!track.participantId || track.isRunning) return;
    networkManager.sendChronoAction({
      type: 'TIMER_START',
      trackId: track.trackId,
      startTime: networkManager.now(),
      elapsedBeforeStart: track.elapsedBeforeStart,
      penaltyMs: track.penaltyMs ?? 0
    });
  };

  const handleStartBatch = () => {
    const myIds = myReadyTracks.map((t) => t.trackId);
    const otherIds = otherReadyTracks
      .filter((t) => joinedTrackIds.includes(t.trackId))
      .map((t) => t.trackId);

    const allToStart = Array.from(new Set([...myIds, ...otherIds]));
    if (allToStart.length === 0) {
      showToast('Inscrivez au moins 1 joueur devant vous avant de démarrer.', 'warning');
      return;
    }

    if (otherIds.length > 0) {
      setWatchedOtherTrackIds((prev) => Array.from(new Set([...prev, ...otherIds])));
    }

    networkManager.sendChronoAction({
      type: 'TIMER_START_BATCH',
      trackIds: allToStart,
      startTime: networkManager.now()
    });
    setJoinedTrackIds([]);
  };

  const handleAdjustTrackTime = (track: TrackState, deltaMs: number) => {
    if (!track.participantId) return;
    const nextPenaltyMs = (track.penaltyMs ?? 0) + deltaMs;
    if (track.isRunning && track.startTime !== null) {
      const currentElapsed = networkManager.now() - track.startTime + track.elapsedBeforeStart;
      const nextElapsed = Math.max(0, Math.round(currentElapsed + deltaMs));
      networkManager.sendChronoAction({
        type: 'TIMER_START',
        trackId: track.trackId,
        startTime: networkManager.now(),
        elapsedBeforeStart: nextElapsed,
        penaltyMs: nextPenaltyMs
      });
    } else {
      const floorMs = track.elapsedBeforeStart > 0 ? MIN_VALID_TIME_MS : 0;
      const nextElapsed = Math.max(floorMs, Math.round(track.elapsedBeforeStart + deltaMs));
      networkManager.sendChronoAction({
        type: 'TIMER_STOP',
        trackId: track.trackId,
        elapsed: nextElapsed,
        penaltyMs: nextPenaltyMs
      });
    }
    showToast(`Piste ${track.trackId} : ${deltaMs > 0 ? '+10 s' : '-10 s'}`, 'info');
  };

  const handleSaveTrackTime = async (track: TrackState) => {
    if (!track.participantId || track.isRunning) return;
    const elapsedMs = Math.max(MIN_VALID_TIME_MS, Math.round(track.elapsedBeforeStart));
    const penaltyMs = track.penaltyMs ?? 0;

    const existing = participants.find((p) => p.id === track.participantId);
    const previousBestMs = existing && hasValidTime(existing) ? existing.timeMs! : null;
    const savedBestMs = previousBestMs !== null ? Math.min(previousBestMs, elapsedMs) : elapsedMs;
    const improvedPersonalBest = previousBestMs === null || elapsedMs < previousBestMs;

    setSavedTrackIds((prev) => (prev.includes(track.trackId) ? prev : [...prev, track.trackId]));

    await onSaveTimeForParticipant(track.participantId, elapsedMs, penaltyMs);

    // Calculer immédiatement la place cumulée à afficher dans le résumé de fin de défi
    const updatedList = participants.map((p) => {
      if (p.id !== track.participantId) return p;
      return { ...p, timeMs: savedBestMs };
    });
    const rankMap = buildRankMap(updatedList);
    const ranked = getRankedParticipants(updatedList);
    const rank = rankMap.get(track.participantId) || ranked.length || 1;

    setResults((prev) => [
      ...prev.filter((r) => r.participantId !== track.participantId),
      {
        trackId: track.trackId,
        participantId: track.participantId!,
        participantName: track.participantName || 'Joueur',
        elapsedMs,
        previousBestMs,
        savedBestMs,
        improvedPersonalBest,
        rank,
        totalRanked: ranked.length
      }
    ]);
  };

  const handleReleaseTrack = (trackId: number) => {
    setSavedTrackIds((prev) => prev.filter((id) => id !== trackId));
    networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId,
      participantId: null,
      participantName: null,
      eventId: event.id,
      judgeId: null,
      judgeName: null
    });
  };

  const handleNewCompetition = () => {
    myTracks.forEach((t) => {
      if (!t.isRunning) handleReleaseTrack(t.trackId);
    });
    setSlotIds([null, null]);
    setRegisterTargetSlot(null);
    setResults([]);
    setSavedTrackIds([]);
    setJoinedTrackIds([]);
    setWatchedOtherTrackIds([]);
  };

  const liveRankMap = useMemo(() => buildRankMap(participants), [participants]);
  const podiumTopThree = useMemo(() => getRankedParticipants(participants).slice(0, 3), [participants]);
  const liveRankedCount = useMemo(() => getRankedParticipants(participants).length, [participants]);
  const waitingParticipantsCount = participants.length - liveRankedCount;

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participants
      .filter((p) => {
        if (participantFilter === 'ranked' && !hasValidTime(p)) return false;
        if (participantFilter === 'waiting' && hasValidTime(p)) return false;
        if (q && !p.name.toLowerCase().includes(q) && !(p.email || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort(compareByRank);
  }, [participants, participantFilter, searchQuery]);

  if (activeTab === 'participants') {
    return (
      <div className="w-full max-w-5xl mx-auto h-full min-h-0 flex flex-col gap-3 court:grid court:grid-cols-[minmax(0,0.38fr)_minmax(0,0.62fr)] court:gap-3">
        <div className="shrink-0 flex flex-col gap-2.5">
          <Card padding="sm" className="court:p-3 space-y-2.5 shadow-sm">
            <h2 className="text-lg sm:text-xl court:text-base font-display font-bold text-app-text">
              Participants ({participants.length})
            </h2>
            <KpiFilterBar
              ariaLabel="Filtrer les participants"
              items={[
                {
                  id: 'all',
                  label: 'Tous',
                  value: participants.length,
                  tone: 'primary',
                  active: participantFilter === 'all',
                  onClick: () => setParticipantFilter('all')
                },
                {
                  id: 'ranked',
                  label: 'Classés',
                  value: liveRankedCount,
                  tone: 'success',
                  active: participantFilter === 'ranked',
                  onClick: () => setParticipantFilter('ranked')
                },
                {
                  id: 'waiting',
                  label: 'En attente',
                  value: waitingParticipantsCount,
                  tone: 'neutral',
                  active: participantFilter === 'waiting',
                  onClick: () => setParticipantFilter('waiting')
                }
              ]}
            />
            <div className="relative">
              <label htmlFor="juge-search-participants" className="sr-only">
                Rechercher un participant
              </label>
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="juge-search-participants"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher"
                className={`${fieldInputClass} pl-9`}
              />
            </div>
          </Card>
        </div>

        <ScrollZone className="flex-1 min-h-0 pt-3 space-y-3 pr-1">
          {filteredParticipants.length === 0 ? (
            <EmptyState
              icon={Users}
              title={participants.length === 0 ? 'Aucun participant inscrit' : 'Aucun résultat'}
              description={
                participants.length === 0
                  ? 'Inscrivez un joueur depuis l’onglet Mes pistes pour lancer un chrono.'
                  : 'Essayez un autre filtre ou effacez la recherche.'
              }
            />
          ) : (
            filteredParticipants.map((p) => {
              const ranked = hasValidTime(p);
              const rank = liveRankMap.get(p.id) ?? null;
              const penaltyMs = getParticipantPenaltyMs(p);
              const penaltyLabel = formatPenaltyLabel(penaltyMs);

              return (
                <Card key={p.id} padding="sm" className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {rank !== null ? (
                        <Badge tone={rank === 1 ? 'primary' : 'neutral'}>#{rank}</Badge>
                      ) : (
                        <Badge tone="neutral">En attente</Badge>
                      )}
                      <span className="font-display font-bold text-sm text-app-text truncate">
                        {p.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs tabular-nums text-app-primary-ink">
                        {ranked ? formatTime(p.timeMs!) : '--:--.--'}
                      </span>
                      {penaltyLabel && (
                        <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
                          {penaltyLabel}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => setEditingParticipant(p)}
                    aria-label={`Modifier le temps de ${p.name}`}
                  >
                    <Edit3 size={14} aria-hidden="true" />
                    <span>{ranked ? 'Modifier' : 'Saisir'}</span>
                  </Button>
                </Card>
              );
            })
          )}
        </ScrollZone>

        <ParticipantTimeModal
          participant={editingParticipant}
          onClose={() => setEditingParticipant(null)}
          onSave={onUpdateParticipantTime}
        />
      </div>
    );
  }

  const allJudgeTracksCompleted = results.length > 0 && myRunningTracks.length === 0 && myPausedUnsavedTracks.length === 0;
  const isRegisterExpanded = registerPanelMode !== null && canAddMorePlayers && !allJudgeTracksCompleted;
  const showStickyPrimaryBar = isRegisterExpanded
    ? registerPanelMode === 'new'
    : canLaunchCommonStart;

  const renderInlineRegisterCard = (targetSlot: 0 | 1) => (
    <Card
      key={`judge-inline-register-card-${targetSlot}`}
      padding="md"
      className="space-y-3 flex flex-col"
      data-testid="judge-inline-register-card"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <UserPlus size={17} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <h3 className="text-sm sm:text-base font-display font-bold text-app-text text-balance">
              {myTracks.length === 0 ? 'Inscrire un joueur devant vous' : 'Inscrire un autre joueur'}
            </h3>
          </div>
          {isRegisterExpanded && (
            <button
              type="button"
              onClick={closeRegisterPanel}
              aria-label="Fermer l'inscription"
              className="w-8 h-8 rounded-full bg-app-surface-subtle border border-app-card-border text-app-text-muted hover:text-app-text flex items-center justify-center cursor-pointer shrink-0"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        {!isRegisterExpanded && myTracks.length === 0 && (
          <p className="text-xs text-app-text-muted">
            Aucun joueur en attente. Inscrivez jusqu&apos;à deux joueurs pour débuter le défi techno chronométré.
          </p>
        )}

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border">
          <Button
            size="sm"
            variant={!isRegisterExpanded || registerPanelMode === 'new' ? 'primary' : 'ghost'}
            onClick={() => openRegisterPanel('new', targetSlot)}
            className="px-2 min-h-10 h-auto py-1.5 leading-tight"
          >
            <UserPlus size={14} className="shrink-0" aria-hidden="true" />
            <span>Nouveau joueur</span>
          </Button>
          <Button
            size="sm"
            variant={isRegisterExpanded && registerPanelMode === 'replay' ? 'primary' : 'ghost'}
            onClick={() => openRegisterPanel('replay', targetSlot)}
            className="px-2 min-h-10 h-auto py-1.5 leading-tight"
          >
            <RotateCcw size={14} className="shrink-0" aria-hidden="true" />
            <span>Déjà inscrit / Rejouer ({replayCandidates.length})</span>
          </Button>
        </div>
      </div>

      {/* Zone extensible animée en douceur à l'ouverture */}
      <div className="judge-register-expand" data-open={isRegisterExpanded ? 'true' : 'false'}>
        <div className="judge-register-expand-inner">
          {isRegisterExpanded && (
            <div className="pt-2 border-t border-app-card-border">
              {registerPanelMode === 'new' ? (
                <form
                  id="juge-inline-register-form"
                  onSubmit={handleRegisterAndSeat}
                  className="space-y-3"
                  noValidate
                >
                  <ContactForm
                    ref={contactFormRef}
                    idPrefix="juge"
                    mode="contest"
                    stepped
                    hidePrimaryAction
                    onStepStateChange={setContactStepState}
                    resetKey={formResetKey}
                    value={contactDraft}
                    onChange={(next) => {
                      setContactDraft(next);
                      setContactErrors({});
                    }}
                    errors={contactErrors}
                    onStepBackFromFirst={closeRegisterPanel}
                    firstStepBackLabel="Annuler"
                  />
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <label htmlFor="juge-replay-search" className="sr-only">
                      Rechercher un joueur ayant déjà joué
                    </label>
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="juge-replay-search"
                      type="text"
                      value={replaySearch}
                      onChange={(e) => setReplaySearch(e.target.value)}
                      placeholder="Rechercher un participant déjà classé"
                      className={`${fieldInputClass} pl-9`}
                    />
                  </div>

                  <p className="text-xs text-app-text-muted">
                    Choisissez un joueur ayant déjà participé pour tenter de battre son meilleur temps personnel (son record reste protégé).
                  </p>

                  {replayCandidates.length === 0 ? (
                    <EmptyState
                      icon={Trophy}
                      title="Aucun participant déjà classé disponible"
                      description="Les participants ayant déjà enregistré un temps et qui ne sont pas sur une piste apparaîtront ici."
                    />
                  ) : (
                    <div className="space-y-2">
                      {replayCandidates.map((p) => {
                        const rank = liveRankMap.get(p.id);
                        return (
                          <div
                            key={p.id}
                            className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {rank && <Badge tone={rank === 1 ? 'primary' : 'neutral'}>#{rank}</Badge>}
                                <span className="font-display font-bold text-sm text-app-text truncate">
                                  {p.name}
                                </span>
                              </div>
                              <span className="text-xs font-mono font-bold text-app-primary-ink block mt-0.5 tabular-nums">
                                Meilleur temps : {formatTime(p.timeMs!)}
                              </span>
                            </div>
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => handleSelectReplayParticipant(p)}
                              aria-label={`Rejouer avec ${p.name}`}
                            >
                              <RotateCcw size={14} aria-hidden="true" />
                              <span>Rejouer</span>
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );

  return (
    <div className="w-full max-w-5xl mx-auto h-full min-h-0 flex flex-col gap-3 court:grid court:grid-cols-[minmax(0,0.34fr)_minmax(0,0.66fr)] court:gap-3">
      {/* En-tête de contexte du poste Juge */}
      <div className="shrink-0 flex flex-col gap-2.5">
        <Card padding="sm" className="court:p-3 flex flex-col gap-1.5 shadow-sm">
          <h2 className="text-lg sm:text-xl court:text-base font-display font-bold text-app-text text-balance">
            Les joueurs de {judgeName}
          </h2>
          <p className="text-xs text-app-text-muted text-balance" data-testid="pistes-du-juge">
            Vous pouvez enregistrer jusqu&apos;à 2 joueurs à la fois.
          </p>
        </Card>
      </div>

      {/* Zone principale : 2 cases fixes (Joueur 1 / Joueur 2) + inscription inline animée + lecture seule + bassin */}
      <div className="flex-1 min-h-0 flex flex-col gap-2.5">
        <ScrollZone className="flex-1 min-h-0 @container pt-3.5 space-y-3.5 pr-1">
          {!allJudgeTracksCompleted && (
            <div
              className={
                isRegisterExpanded
                  ? 'grid grid-cols-1 gap-3'
                  : !canAddMorePlayers && myTracks.length === 1
                    ? 'grid grid-cols-1 gap-3'
                    : myTracks.length >= 2
                      ? 'grid grid-cols-2 gap-2.5 sm:gap-3'
                      : 'grid grid-cols-1 @md:grid-cols-2 gap-3'
              }
            >
              {isRegisterExpanded ? (
                renderInlineRegisterCard(registerTargetSlot ?? (slot0Track === null ? 0 : 1))
              ) : (
                <>
                  {/* Case 1 : Joueur 1 ou carte d'inscription si la case 1 est libre */}
                  {slot0Track ? (
                    <JudgeTrackCard
                      key={slot0Track.trackId}
                      slotLabel="Joueur 1"
                      track={slot0Track}
                      isSaved={savedTrackIds.includes(slot0Track.trackId)}
                      compactSideBySide={myTracks.length >= 2}
                      onStartSingle={handleStartSingleTrack}
                      onPauseTrack={handlePauseTrack}
                      onResumeTrack={handleResumeTrack}
                      onSaveTrackTime={(t) => void handleSaveTrackTime(t)}
                      onAdjustTrackTime={handleAdjustTrackTime}
                      onRelease={handleReleaseTrack}
                    />
                  ) : canAddMorePlayers ? (
                    renderInlineRegisterCard(0)
                  ) : null}

                  {/* Case 2 : Joueur 2, sinon carte d'inscription dès qu'un joueur est en Case 1, sinon piste libre */}
                  {slot1Track ? (
                    <JudgeTrackCard
                      key={slot1Track.trackId}
                      slotLabel="Joueur 2"
                      track={slot1Track}
                      isSaved={savedTrackIds.includes(slot1Track.trackId)}
                      compactSideBySide={myTracks.length >= 2}
                      onStartSingle={handleStartSingleTrack}
                      onPauseTrack={handlePauseTrack}
                      onResumeTrack={handleResumeTrack}
                      onSaveTrackTime={(t) => void handleSaveTrackTime(t)}
                      onAdjustTrackTime={handleAdjustTrackTime}
                      onRelease={handleReleaseTrack}
                    />
                  ) : slot0Track && canAddMorePlayers ? (
                    renderInlineRegisterCard(1)
                  ) : canAddMorePlayers ? (
                    <Card
                      padding="md"
                      className="hidden @md:flex flex-col items-center justify-center text-center gap-2 border-dashed min-h-40 text-app-text-muted cursor-pointer hover:border-primary/50 transition-colors"
                      onClick={() => openRegisterPanel('new', 0)}
                    >
                      <div className="w-10 h-10 rounded-full bg-app-surface-subtle border border-app-card-border flex items-center justify-center">
                        <Timer size={18} className="text-app-primary-ink" aria-hidden="true" />
                      </div>
                      <p className="text-xs font-display font-bold text-app-text">
                        Joueur 2 • Piste libre
                      </p>
                      <p className="text-micro max-w-48">
                        Touchez ici pour inscrire un deuxième joueur simultanément.
                      </p>
                    </Card>
                  ) : null}
                </>
              )}
            </div>
          )}

          {/* Joueurs suivis/jumelés avec d'autres animateurs (lecture seule uniquement, juste en dessous des 2 premières cases) */}
          {!isRegisterExpanded && watchedOtherTracks.length > 0 && !allJudgeTracksCompleted && (
            <div className="space-y-2" data-testid="other-judges-readonly-tracks">
              <h3 className="text-xs font-display font-bold text-app-text-muted">
                Autres animateurs en parallèle (lecture seule)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {watchedOtherTracks.map((t) => (
                  <OtherJudgeTrackCard
                    key={t.trackId}
                    track={t}
                    canRemove={!t.isRunning && t.elapsedBeforeStart === 0}
                    onRemove={handleUnwatchOtherTrack}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Bassin de départ commun (uniquement les joueurs en attente + prêts chez d'autres animateurs) */}
          {canShowCommonPool && (
            <Card padding="md" className="space-y-3" data-testid="judge-common-pool">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users size={16} className="text-app-primary-ink" aria-hidden="true" />
                  <h3 className="text-sm sm:text-base font-display font-bold text-app-text">
                    Bassin de départ commun
                  </h3>
                </div>
                <span className="text-xs text-app-text-muted">
                  Participants en attente et animateurs prêts
                </span>
              </div>

              {otherReadyTracks.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-app-primary-ink">
                    Prêts chez d&apos;autres animateurs ({otherReadyTracks.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {otherReadyTracks.map((t) => {
                      const checked = joinedTrackIds.includes(t.trackId);
                      return (
                        <button
                          key={t.trackId}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleJoinTrack(t.trackId)}
                          className={`min-h-12 p-3 rounded-xl border-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            checked
                              ? 'bg-app-primary-soft border-primary text-app-text'
                              : 'bg-app-input border-app-card-border text-app-text-muted'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-sm font-bold block text-app-text truncate">{t.participantName}</span>
                            <span className="text-micro block truncate">
                              Avec {t.judgeName || 'un autre animateur'} • Piste {t.trackId}
                            </span>
                          </div>
                          {checked && <Check size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {availablePoolParticipants.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-app-text-muted">
                    Participants en attente ({availablePoolParticipants.length}) — touchez pour placer devant vous
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {availablePoolParticipants.slice(0, 12).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAssignWaitingParticipant(p)}
                        aria-label={`Placer ${p.name} devant vous`}
                        className="min-h-11 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors bg-app-input text-app-text border-app-card-border hover:border-primary hover:bg-app-primary-soft/50"
                      >
                        <UserPlus size={14} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                        <span>{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Carte Résultat du défi en lecture seule : Podium Top 3 + Dernier(s) participant(s) */}
          {results.length > 0 && (
          <Card variant="highlight" padding="md" className="space-y-4" data-testid="judge-challenge-result-card">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Trophy size={20} className="text-app-primary-ink" aria-hidden="true" />
                <h3 className="text-lg sm:text-xl font-display font-bold text-app-text">
                  Résultat du défi
                </h3>
              </div>
              <Badge tone="neutral">Lecture seule</Badge>
            </div>

            {/* Podium Top 3 cumulé */}
            {podiumTopThree.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-display font-bold text-app-text-muted block">
                  Podium du concours (Top 3)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {podiumTopThree.map((leader, idx) => {
                    const isFirst = idx === 0;
                    const PodiumIcon = isFirst ? Crown : Medal;
                    return (
                      <div
                        key={leader.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                          isFirst
                            ? 'bg-warning-soft/75 border-warning-border text-app-text'
                            : 'bg-app-surface-subtle border-app-card-border text-app-text'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                              isFirst
                                ? 'bg-warning/15 border-warning/40 text-warning'
                                : 'bg-app-card border-app-card-border text-app-primary-ink'
                            }`}
                          >
                            <PodiumIcon size={14} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <span className="text-micro font-bold text-app-text-muted block">
                              {idx === 0 ? '1er' : `${idx + 1}e`}
                            </span>
                            <span className="font-display font-bold text-sm text-app-text block truncate">
                              {leader.name}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono font-black text-sm tabular-nums text-app-primary-ink shrink-0">
                          {formatTime(leader.timeMs!)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Dernier(s) participant(s) devant le juge (lecture seule) */}
            <div className="space-y-2">
              <span className="text-xs font-display font-bold text-app-text-muted block">
                {results.length > 1 ? 'Derniers participants enregistrés' : 'Dernier participant enregistré'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.map((res) => {
                  const liveParticipant = participants.find((p) => p.id === res.participantId);
                  const bestTimeMs =
                    liveParticipant && hasValidTime(liveParticipant)
                      ? liveParticipant.timeMs!
                      : res.savedBestMs;
                  const currentRank = liveRankMap.get(res.participantId) ?? res.rank;
                  const currentTotal = liveRankedCount > 0 ? liveRankedCount : res.totalRanked;

                  return (
                    <Card key={res.participantId} variant="subtle" padding="sm" className="rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-base text-app-text truncate">
                          {res.participantName}
                        </span>
                        <Badge tone="primary">
                          Place #{currentRank} / {currentTotal}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="font-mono text-2xl sm:text-3xl font-black text-app-primary-ink tabular-nums">
                          {formatTime(res.elapsedMs)}
                        </div>
                        {res.previousBestMs !== null && (
                          res.improvedPersonalBest ? (
                            <Badge tone="success">Nouveau record personnel !</Badge>
                          ) : (
                            <Badge tone="neutral">
                              Meilleur temps conservé : {formatTime(bestTimeMs)}
                            </Badge>
                          )
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
              <p className="text-micro text-app-text-muted">
                Pour corriger un chrono déjà enregistré, utilisez uniquement l&apos;onglet Participants.
              </p>
            </div>

            <Card variant="subtle" padding="sm" className="rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold text-app-primary-ink">
                <Gift size={15} aria-hidden="true" />
                <span>Rappel des prix à gagner</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-app-card border border-app-card-border">
                  <span className="text-micro font-bold text-warning block">Grand prix • Meilleur chrono</span>
                  <strong className="text-app-text">{prizes.best.title}</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-app-card border border-app-card-border">
                  <span className="text-micro font-bold text-app-primary-ink block">Prix de participation • Tirage parmi tous</span>
                  <strong className="text-app-text">{prizes.raffle.title}</strong>
                </div>
              </div>
            </Card>

            {myRunningTracks.length === 0 && myPausedUnsavedTracks.length === 0 && (
              <Button
                variant="primary"
                size="lg"
                onClick={handleNewCompetition}
                className="w-full"
              >
                <RotateCcw size={18} aria-hidden="true" />
                <span>Nouvelle compétition</span>
              </Button>
            )}
          </Card>
        )}
        </ScrollZone>

        {/* Gros bouton vert intelligent en bas de l'écran des pistes : affiché uniquement lorsqu'utile */}
        {showStickyPrimaryBar && (
          <div className="shrink-0 pt-1">
            {isRegisterExpanded && registerPanelMode === 'new' ? (
              contactStepState.isFinalStep ? (
                <Button
                  variant="primary"
                  size="lg"
                  type="submit"
                  form="juge-inline-register-form"
                  data-primary-action
                  className="w-full shadow-md court:min-h-10 clavier:min-h-10"
                >
                  <span>Inscrire et placer devant moi</span>
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => contactFormRef.current?.nextStep()}
                  data-primary-action
                  className="w-full shadow-md court:min-h-10 clavier:min-h-10"
                >
                  <span>Suivant</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Button>
              )
            ) : (
              <Button
                variant="primary"
                size="lg"
                onClick={handleStartBatch}
                data-primary-action
                className="w-full shadow-md court:min-h-10"
              >
                <Play size={18} fill="currentColor" aria-hidden="true" />
                <span>Démarrer le chronomètre commun ({totalCompetitorsToStart} joueurs)</span>
              </Button>
            )}
          </div>
        )}
      </div>

      <ParticipantTimeModal
        participant={editingParticipant}
        onClose={() => setEditingParticipant(null)}
        onSave={onUpdateParticipantTime}
      />
    </div>
  );
}
