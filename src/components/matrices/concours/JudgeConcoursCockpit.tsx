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
  Search
} from 'lucide-react';
import type { EventSettings, Participant, TrackState } from '../../../types';
import type { ContestPrizes } from '../../../utils/prizes';
import { formatTime } from '../../shared/Stopwatch';
import { useTrackElapsed } from '../../../hooks/useTrackElapsed';
import { buildRankMap, compareByRank, getRankedParticipants, hasValidTime } from '../../../utils/ranking';
import {
  MIN_VALID_TIME_MS,
  PENALTY_STEP_MS,
  clampValidTimeMs,
  formatPenaltyLabel,
  getParticipantPenaltyMs
} from '../../../utils/time';
import { networkManager } from '../../../network';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import EmptyState from '../../shared/EmptyState';
import KpiFilterBar from '../../shared/KpiFilterBar';
import Modal from '../../shared/Modal';
import ParticipantTimeModal from '../../shared/ParticipantTimeModal';
import ContactForm from '../../shared/ContactForm';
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
  rank: number;
  totalRanked: number;
}

interface JudgeTrackCardProps {
  slotLabel: string;
  track: TrackState;
  onStopAndFinish: (track: TrackState) => void;
  onAdjustTrackTime: (track: TrackState, deltaMs: number) => void;
  onRelease: (trackId: number) => void;
}

function JudgeTrackCard({
  slotLabel,
  track,
  onStopAndFinish,
  onAdjustTrackTime,
  onRelease
}: JudgeTrackCardProps) {
  const elapsed = useTrackElapsed(track);
  const penaltyMs = track.penaltyMs ?? 0;
  const penaltyLabel = formatPenaltyLabel(penaltyMs);
  const isFinished = !track.isRunning && elapsed > 0;

  return (
    <Card variant="highlight" padding="md" className="court:p-3 flex flex-col justify-between gap-3 court:gap-2 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-micro font-bold text-app-primary-ink">
              {slotLabel} • Piste {track.trackId}
            </span>
            {!isFinished && penaltyLabel && (
              <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
                {penaltyLabel}
              </Badge>
            )}
          </div>
          <h3 className="text-lg sm:text-xl court:text-base font-display font-bold text-app-text truncate">
            {track.participantName}
          </h3>
        </div>
        {!track.isRunning && (
          <Button
            size="icon-sm"
            variant="subtle"
            onClick={() => onRelease(track.trackId)}
            aria-label={`Retirer ${track.participantName}`}
            title="Retirer ce joueur de la manche"
          >
            <X size={15} aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="py-3 court:py-2 px-3 rounded-xl bg-app-input border border-app-card-border text-center">
        <span className="font-mono text-3xl sm:text-5xl court:text-3xl font-black tracking-wide text-app-text tabular-nums">
          {formatTime(elapsed)}
        </span>
      </div>

      {track.isRunning && (
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant="subtle"
            onClick={() => onAdjustTrackTime(track, -PENALTY_STEP_MS)}
            className="min-h-11 court:min-h-9"
            aria-label={`Retirer 10 secondes à ${track.participantName || 'ce joueur'}`}
          >
            <MinusCircle size={15} className="text-success" aria-hidden="true" />
            <span>-10 s</span>
          </Button>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => onAdjustTrackTime(track, PENALTY_STEP_MS)}
            className="min-h-11 court:min-h-9"
            aria-label={`Ajouter 10 secondes à ${track.participantName || 'ce joueur'}`}
          >
            <PlusCircle size={15} className="text-warning" aria-hidden="true" />
            <span>+10 s</span>
          </Button>
        </div>
      )}

      {track.isRunning ? (
        <Button
          variant="danger"
          size="lg"
          onClick={() => onStopAndFinish(track)}
          className="w-full min-h-14 court:min-h-11 font-bold"
        >
          <Square size={18} fill="currentColor" aria-hidden="true" />
          <span>Arrêter {track.participantName}</span>
        </Button>
      ) : (
        <Badge tone={isFinished ? 'success' : 'primary'} className="w-full justify-center py-1.5">
          {isFinished ? 'Terminé' : 'Prêt au départ'}
        </Badge>
      )}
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
  onClearParticipantTime?: (participantId: string) => Promise<void>;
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
  onUpdateParticipantTime,
  onClearParticipantTime
}: JudgeConcoursCockpitProps) {
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [participantFilter, setParticipantFilter] = useState<'all' | 'ranked' | 'waiting'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [contactDraft, setContactDraft] = useState<ContactDraft>(() => emptyContactDraft('contest'));
  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  const [formResetKey, setFormResetKey] = useState(0);
  const [selectedPoolIds, setSelectedPoolIds] = useState<string[]>([]);
  const [joinedTrackIds, setJoinedTrackIds] = useState<number[]>([]);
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
  useEffect(() => {
    if (ownedTracks.length >= MAX_TRACKS_PER_JUDGE) return;
    if (Date.now() - lastClaimAt.current < 3000) return;
    const libres = Object.values(tracks)
      .filter((t) => !t.ownerJudgeId && !t.participantId)
      .sort((a, b) => a.trackId - b.trackId)
      .slice(0, MAX_TRACKS_PER_JUDGE - ownedTracks.length)
      .map((t) => t.trackId);
    if (libres.length === 0) return;
    lastClaimAt.current = Date.now();
    networkManager.sendChronoAction({ type: 'JUDGE_CLAIM', judgeId, judgeName, trackIds: libres });
  }, [tracks, ownedTracks.length, judgeId, judgeName]);

  // Refus du PC hôte : message clair, le juge recommence (le joueur reste inscrit, sans piste)
  useEffect(() => {
    const previous = networkManager.onChronoRejected;
    networkManager.onChronoRejected = (info) => {
      if (info.actionType === 'JUDGE_CLAIM') {
        lastClaimAt.current = 0;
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

  // Pistes contrôlées par CET animateur juge (max 2 joueurs à la fois)
  const myTracks = useMemo(
    () =>
      Object.values(tracks)
        .filter((t) => t.participantId && t.eventId === event.id && t.judgeId === judgeId)
        .sort((a, b) => a.trackId - b.trackId)
        .slice(0, 2),
    [tracks, event.id, judgeId]
  );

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

  // Bassin des participants inscrits disponibles pour un jumelage ou une nouvelle manche
  const activeTrackParticipantIds = useMemo(
    () => new Set(Object.values(tracks).map((t) => t.participantId).filter(Boolean) as string[]),
    [tracks]
  );

  const availablePoolParticipants = useMemo(
    () => participants.filter((p) => !activeTrackParticipantIds.has(p.id)),
    [participants, activeTrackParticipantIds]
  );

  const myReadyTracks = myTracks.filter((t) => !t.isRunning && t.elapsedBeforeStart === 0);
  const myRunningTracks = myTracks.filter((t) => t.isRunning);
  const canAddMorePlayers = myTracks.length + results.length < 2;

  // Seulement parmi les pistes réservées à ce juge
  const findFreeTrack = (): TrackState | undefined => ownedTracks.find((t) => t.participantId === null);

  const assignToFreeTrack = (participant: Participant) => {
    if (myTracks.length >= 2) {
      showToast('Vous contrôlez déjà le maximum de 2 joueurs simultanés.', 'warning');
      return false;
    }
    const free = findFreeTrack();
    if (!free) {
      showToast(
        ownedTracks.length === 0
          ? 'Réservation de vos pistes en cours auprès du PC hôte. Réessayez dans un instant.'
          : 'Vos pistes sont occupées.',
        'warning'
      );
      return false;
    }
    networkManager.sendChronoAction({
      type: 'TRACK_ASSIGN',
      trackId: free.trackId,
      participantId: participant.id,
      participantName: participant.name,
      eventId: event.id,
      judgeId,
      judgeName
    });
    return true;
  };

  // Inscription directe du joueur assis devant le juge (pas de file d'attente intermédiaire)
  const handleRegisterAndSeat = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setContactDraft(emptyContactDraft('contest'));
    setContactErrors({});
    setFormResetKey((k) => k + 1);
    setShowRegisterModal(false);

    if (assignToFreeTrack(newParticipant)) {
      showToast(`${name} est prêt devant vous !`, 'success');
    }
  };

  const toggleJoinTrack = (trackId: number) => {
    setJoinedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const togglePoolParticipant = (id: string) => {
    setSelectedPoolIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleStartBatch = () => {
    // 1. Assigner d'abord les joueurs choisis depuis le bassin (si des pistes sont libres pour suivre la partie)
    const assignedFromPoolTrackIds: number[] = [];
    const freeTracks = ownedTracks.filter((t) => t.participantId === null);

    let freeIdx = 0;
    for (const pid of selectedPoolIds) {
      const p = participants.find((part) => part.id === pid);
      const slot = freeTracks[freeIdx];
      if (!p || !slot) break;
      networkManager.sendChronoAction({
        type: 'TRACK_ASSIGN',
        trackId: slot.trackId,
        participantId: p.id,
        participantName: p.name,
        eventId: event.id,
        judgeId,
        judgeName
      });
      assignedFromPoolTrackIds.push(slot.trackId);
      freeIdx++;
    }

    const myIds = myReadyTracks.map((t) => t.trackId);
    const otherIds = otherReadyTracks
      .filter((t) => joinedTrackIds.includes(t.trackId))
      .map((t) => t.trackId);

    const allToStart = Array.from(new Set([...myIds, ...otherIds, ...assignedFromPoolTrackIds]));
    if (allToStart.length === 0) {
      showToast('Inscrivez au moins 1 joueur devant vous avant de démarrer.', 'warning');
      return;
    }

    networkManager.sendChronoAction({
      type: 'TIMER_START_BATCH',
      trackIds: allToStart,
      startTime: networkManager.now()
    });
    setSelectedPoolIds([]);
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
      const nextElapsed = Math.max(0, Math.round(track.elapsedBeforeStart + deltaMs));
      networkManager.sendChronoAction({
        type: 'TIMER_STOP',
        trackId: track.trackId,
        elapsed: nextElapsed,
        penaltyMs: nextPenaltyMs
      });
    }
    showToast(`Piste ${track.trackId} : ${deltaMs > 0 ? '+10 s' : '-10 s'}`, 'info');
  };

  const handleStopAndFinish = async (track: TrackState) => {
    if (!track.participantId || !track.isRunning || track.startTime === null) return;
    const elapsedMs = Math.max(1, Math.round(networkManager.now() - track.startTime + track.elapsedBeforeStart));
    const penaltyMs = track.penaltyMs ?? 0;

    networkManager.sendChronoAction({
      type: 'TIMER_STOP',
      trackId: track.trackId,
      elapsed: elapsedMs,
      penaltyMs
    });

    await onSaveTimeForParticipant(track.participantId, elapsedMs, penaltyMs);

    // Calculer immédiatement la place cumulée à afficher dans le résumé de fin de défi
    const updatedList = participants.map((p) => {
      if (p.id !== track.participantId) return p;
      const best = typeof p.timeMs === 'number' && p.timeMs > 0 ? Math.min(p.timeMs, elapsedMs) : elapsedMs;
      return { ...p, timeMs: best };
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
        rank,
        totalRanked: ranked.length
      }
    ]);
  };

  const handleReleaseTrack = (trackId: number) => {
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
    setResults([]);
    setSelectedPoolIds([]);
    setJoinedTrackIds([]);
  };

  const totalCompetitorsToStart =
    myReadyTracks.length +
    otherReadyTracks.filter((t) => joinedTrackIds.includes(t.trackId)).length +
    selectedPoolIds.length;

  const liveRankMap = useMemo(() => buildRankMap(participants), [participants]);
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
                placeholder="Rechercher un participant…"
                className={`${fieldInputClass} pl-9`}
              />
            </div>
          </Card>
        </div>

        <ScrollZone className="flex-1 min-h-0 space-y-2 pr-1">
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
          onClear={onClearParticipantTime}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto h-full min-h-0 flex flex-col gap-3 court:grid court:grid-cols-[minmax(0,0.38fr)_minmax(0,0.62fr)] court:gap-3">
      {/* Colonne de contrôle : statut des pistes + bouton primaire principal */}
      <div className="shrink-0 flex flex-col gap-2.5">
        <Card padding="sm" className="court:p-3 flex flex-col gap-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-micro font-bold text-app-primary-ink block court:hidden">
                Animateur Juge • {judgeName}
              </span>
              <h2 className="text-lg sm:text-xl court:text-base font-display font-bold text-app-text">
                Mes joueurs devant moi ({myTracks.length}/2)
              </h2>
              <p className="text-xs text-app-text-muted" data-testid="pistes-du-juge">
                {ownedTracks.length > 0
                  ? `Vos pistes : ${ownedTracks.map((t) => t.trackId).join(' et ')}`
                  : 'Réservation de vos pistes…'}
              </p>
            </div>
          </div>

          {canAddMorePlayers && myRunningTracks.length === 0 && (myTracks.length > 0 || results.length > 0) && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setShowRegisterModal(true)}
              className="w-full"
            >
              <UserPlus size={16} className="text-app-primary-ink" aria-hidden="true" />
              <span>+ Inscrire un joueur devant moi</span>
            </Button>
          )}

          {myReadyTracks.length > 0 && myRunningTracks.length === 0 && (
            <Button
              variant="primary"
              size="lg"
              onClick={handleStartBatch}
              data-primary-action
              className="w-full shadow-md"
            >
              <Play size={18} fill="currentColor" aria-hidden="true" />
              <span>
                {totalCompetitorsToStart > myReadyTracks.length
                  ? `Départ commun (${totalCompetitorsToStart} joueurs)`
                  : myReadyTracks.length === 2
                    ? 'Démarrer mes 2 joueurs'
                    : 'Démarrer le chronomètre'}
              </span>
            </Button>
          )}
        </Card>
      </div>

      {/* Colonne principale : pistes actives, départ commun ou résultats */}
      <ScrollZone className="flex-1 min-h-0 space-y-3 pr-1">
        {myTracks.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myTracks.map((track, idx) => (
              <JudgeTrackCard
                key={track.trackId}
                slotLabel={`Joueur ${idx + 1}`}
                track={track}
                onStopAndFinish={handleStopAndFinish}
                onAdjustTrackTime={handleAdjustTrackTime}
                onRelease={handleReleaseTrack}
              />
            ))}
          </div>
        )}

        {myTracks.length === 0 && results.length === 0 && (
          <EmptyState
            icon={Timer}
            title="Aucun joueur devant vous pour l'instant"
            description="Inscrivez 1 ou 2 joueurs assis devant vous pour démarrer le défi et les arrêter séparément."
            actionLabel="Inscrire mon 1er joueur"
            onAction={() => setShowRegisterModal(true)}
          />
        )}

        {myReadyTracks.length > 0 && myRunningTracks.length === 0 && (otherReadyTracks.length > 0 || availablePoolParticipants.length > 0) && (
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-app-primary-ink" aria-hidden="true" />
                <h3 className="text-sm sm:text-base font-display font-bold text-app-text">
                  Bassin de départ commun (optionnel)
                </h3>
              </div>
              <span className="text-xs text-app-text-muted">
                Jumelez un, plusieurs ou aucun autre joueur prêt
              </span>
            </div>

            {otherReadyTracks.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-app-primary-ink">
                  Prêts chez d'autres animateurs ({otherReadyTracks.length})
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
                        <div>
                          <span className="text-sm font-bold block text-app-text">{t.participantName}</span>
                          <span className="text-micro block">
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
                  Autres participants inscrits dans le bassin ({availablePoolParticipants.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {availablePoolParticipants.slice(0, 8).map((p) => {
                    const checked = selectedPoolIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => togglePoolParticipant(p.id)}
                        className={`min-h-11 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                          checked
                            ? 'bg-primary text-secondary border-primary'
                            : 'bg-app-input text-app-text border-app-card-border'
                        }`}
                      >
                        {checked && <Check size={14} aria-hidden="true" />}
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
        )}

        {results.length > 0 && (
          <Card variant="highlight" padding="md" className="space-y-4">
            <div className="flex items-center gap-2">
              <Trophy size={20} className="text-app-primary-ink" aria-hidden="true" />
              <h3 className="text-lg sm:text-xl font-display font-bold text-app-text">
                Résultat du défi
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {results.map((res) => {
                const liveParticipant = participants.find((p) => p.id === res.participantId);
                const currentTimeMs =
                  liveParticipant && hasValidTime(liveParticipant)
                    ? liveParticipant.timeMs!
                    : res.elapsedMs;
                const currentPenaltyMs = liveParticipant ? getParticipantPenaltyMs(liveParticipant) : 0;
                const currentPenaltyLabel = formatPenaltyLabel(currentPenaltyMs);
                const currentRank = liveRankMap.get(res.participantId) ?? res.rank;
                const currentTotal = liveRankedCount > 0 ? liveRankedCount : res.totalRanked;
                const editableTarget: Participant = liveParticipant || {
                  id: res.participantId,
                  eventId: event.id,
                  name: res.participantName,
                  email: '',
                  timeMs: currentTimeMs,
                  registeredAt: Date.now()
                };

                return (
                  <Card key={res.participantId} variant="subtle" padding="sm" className="rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-base text-app-text truncate">
                        {res.participantName}
                      </span>
                      <Badge tone="primary">
                        Place #{currentRank} / {currentTotal}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono text-2xl sm:text-3xl font-black text-app-primary-ink tabular-nums">
                        {formatTime(currentTimeMs)}
                      </div>
                      {currentPenaltyLabel && (
                        <Badge tone={currentPenaltyMs > 0 ? 'warning' : 'success'}>
                          {currentPenaltyLabel}
                        </Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-app-card-border">
                      <Button
                        size="sm"
                        variant="subtle"
                        className="rounded-lg"
                        disabled={currentTimeMs <= MIN_VALID_TIME_MS}
                        onClick={() =>
                          void onUpdateParticipantTime(
                            res.participantId,
                            clampValidTimeMs(currentTimeMs - PENALTY_STEP_MS),
                            currentPenaltyMs - PENALTY_STEP_MS
                          )
                        }
                        aria-label={`Retirer 10 secondes à ${res.participantName}`}
                      >
                        <MinusCircle size={14} className="text-success" aria-hidden="true" />
                        <span>-10 s</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="subtle"
                        className="rounded-lg"
                        onClick={() =>
                          void onUpdateParticipantTime(
                            res.participantId,
                            clampValidTimeMs(currentTimeMs + PENALTY_STEP_MS),
                            currentPenaltyMs + PENALTY_STEP_MS
                          )
                        }
                        aria-label={`Ajouter 10 secondes à ${res.participantName}`}
                      >
                        <PlusCircle size={14} className="text-warning" aria-hidden="true" />
                        <span>+10 s</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="subtle"
                        className="rounded-lg"
                        onClick={() => setEditingParticipant(editableTarget)}
                        aria-label={`Modifier le temps de ${res.participantName}`}
                      >
                        <Edit3 size={14} aria-hidden="true" />
                        <span>Modifier</span>
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>

            <Card variant="subtle" padding="sm" className="rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold text-app-primary-ink">
                <Gift size={15} aria-hidden="true" />
                <span>Rappel des prix à gagner</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-app-card border border-app-card-border">
                  <span className="text-micro font-bold text-app-text-muted block">Meilleur chrono</span>
                  <strong className="text-app-text">{prizes.best.title}</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-app-card border border-app-card-border">
                  <span className="text-micro font-bold text-app-text-muted block">Tirage parmi tous</span>
                  <strong className="text-app-text">{prizes.raffle.title}</strong>
                </div>
              </div>
            </Card>

            {myRunningTracks.length === 0 && (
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

      {/* Modale d'inscription directe devant le juge */}
      <Modal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        title="Inscrire un joueur devant vous"
        icon={UserPlus}
      >
        <form onSubmit={handleRegisterAndSeat} className="space-y-4" noValidate>
          <ContactForm
            idPrefix="juge"
            mode="contest"
            stepped
            resetKey={formResetKey}
            value={contactDraft}
            onChange={(next) => {
              setContactDraft(next);
              setContactErrors({});
            }}
            errors={contactErrors}
            renderSubmitActions={() => (
              <Button type="submit" variant="primary" size="md">
                Inscrire et placer devant moi
              </Button>
            )}
          />
        </form>
      </Modal>

      <ParticipantTimeModal
        participant={editingParticipant}
        onClose={() => setEditingParticipant(null)}
        onSave={onUpdateParticipantTime}
        onClear={onClearParticipantTime}
      />
    </div>
  );
}
