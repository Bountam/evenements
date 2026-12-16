import React, { useEffect, useState } from 'react';
import { Check, Clock, MinusCircle, PlusCircle, RotateCcw, Trash2 } from 'lucide-react';
import type { Participant } from '../../types';
import { hasValidTime } from '../../utils/ranking';
import {
  MIN_VALID_TIME_MS,
  PENALTY_STEP_MS,
  clampValidTimeMs,
  formatPenaltyLabel,
  getParticipantPenaltyMs,
  parseTimeInputToMs
} from '../../utils/time';
import Badge from './Badge';
import Button from './Button';
import { confirmDialog } from './ConfirmDialog';
import Modal from './Modal';
import { formatTime } from './Stopwatch';
import TextField from './TextField';
import { showToast } from './Toast';

interface ParticipantTimeModalProps {
  participant: Participant | null;
  onClose: () => void;
  onSave: (participantId: string, newTimeMs: number, nextPenaltyMs: number) => Promise<void>;
  onClear?: (participantId: string) => Promise<void>;
  onDelete?: (participantId: string) => Promise<void>;
}

/** Modale partagée Admin & Juge pour modifier manuellement un chrono et appliquer ±10 s. */
export default function ParticipantTimeModal({
  participant,
  onClose,
  onSave,
  onClear,
  onDelete
}: ParticipantTimeModalProps) {
  const [value, setValue] = useState('');
  const [penaltyMs, setPenaltyMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!participant) return;
    setValue(hasValidTime(participant) ? formatTime(participant.timeMs!) : '');
    setPenaltyMs(getParticipantPenaltyMs(participant));
    setError(null);
    setSaving(false);
  }, [participant?.id]);

  const parsedMs = parseTimeInputToMs(value);
  const penaltyLabel = formatPenaltyLabel(penaltyMs);

  const handleAdjust = (deltaMs: number) => {
    const currentMs = parseTimeInputToMs(value);
    if (currentMs === null) {
      setError('Saisissez d’abord un temps valide (ex. 01:24.50 ou 84.5).');
      showToast('Saisissez d’abord un temps avant d’appliquer un ajustement.', 'warning');
      return;
    }
    if (deltaMs < 0 && currentMs <= MIN_VALID_TIME_MS) {
      return;
    }
    const nextMs = clampValidTimeMs(currentMs + deltaMs);
    setValue(formatTime(nextMs));
    setPenaltyMs((prev) => prev + deltaMs);
    setError(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!participant || saving) return;
    const ms = parseTimeInputToMs(value);
    if (ms === null || ms <= 0) {
      setError('Format attendu : MM:SS.cc ou nombre de secondes (ex. 84.5).');
      return;
    }
    setSaving(true);
    try {
      await onSave(participant.id, clampValidTimeMs(ms), penaltyMs);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!participant || !onClear || saving) return;
    const confirmed = await confirmDialog({
      title: 'Effacer ce temps ?',
      message: `Le temps de ${participant.name} (${formatTime(participant.timeMs || 0)}) sera effacé et le participant repassera en attente.`,
      confirmLabel: 'Effacer le temps',
      tone: 'destructive'
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await onClear(participant.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!participant || !onDelete || saving) return;
    const confirmed = await confirmDialog({
      title: 'Supprimer ce participant ?',
      message: `${participant.name} sera retiré définitivement du concours (temps et inscription supprimés).`,
      confirmLabel: 'Supprimer',
      tone: 'destructive'
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await onDelete(participant.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(participant)}
      onClose={onClose}
      title={participant ? `Temps de ${participant.name}` : 'Modifier le temps'}
      icon={Clock}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-2">
            {participant && onDelete && (
              <Button
                variant="danger"
                size="md"
                onClick={() => void handleDelete()}
                disabled={saving}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Supprimer</span>
              </Button>
            )}
            {participant && onClear && hasValidTime(participant) && (
              <Button
                variant="subtle"
                size="md"
                onClick={() => void handleClear()}
                disabled={saving}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Effacer le temps</span>
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="subtle" size="md" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => void handleSubmit()}
              disabled={saving}
            >
              <Check size={15} aria-hidden="true" />
              <span>Enregistrer</span>
            </Button>
          </div>
        </div>
      }
    >
      {participant && (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          <div className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-2">
            <div>
              <span className="text-micro font-semibold text-app-text-muted block">
                Aperçu du chrono enregistré
              </span>
              <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-app-primary-ink">
                {parsedMs !== null ? formatTime(parsedMs) : '--:--.--'}
              </span>
            </div>
            {penaltyLabel && (
              <Badge tone={penaltyMs > 0 ? 'warning' : 'success'}>
                {penaltyLabel}
              </Badge>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-app-text block">
              Ajustement rapide (pénalité / bonus)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="subtle"
                size="md"
                onClick={() => handleAdjust(-PENALTY_STEP_MS)}
                disabled={saving || parsedMs === null || parsedMs <= MIN_VALID_TIME_MS}
                aria-label={`Retirer 10 secondes à ${participant.name}`}
              >
                <MinusCircle size={16} className="text-success" aria-hidden="true" />
                <span>-10 s</span>
              </Button>
              <Button
                variant="subtle"
                size="md"
                onClick={() => handleAdjust(PENALTY_STEP_MS)}
                disabled={saving || parsedMs === null}
                aria-label={`Ajouter 10 secondes à ${participant.name}`}
              >
                <PlusCircle size={16} className="text-warning" aria-hidden="true" />
                <span>+10 s</span>
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <TextField
              id="participant-time-edit-input"
              label="Temps final"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              placeholder="01:24.50 ou 84.5"
              error={error}
              inputClassName="font-mono"
            />
            <p className="text-micro text-app-text-muted">
              Format MM:SS.cc ou nombre de secondes. Remplace directement le temps du participant.
            </p>
          </div>
        </form>
      )}
    </Modal>
  );
}
