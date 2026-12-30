import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Gift, ImageOff, Loader2, RotateCcw, Trophy, Undo2, Upload } from 'lucide-react';
import { ContestPrize, ContestPrizes, DEFAULT_CONTEST_PRIZES, resizeImageFile } from '../../utils/prizes';
import Button from './Button';
import Modal from './Modal';
import { fieldInputClass, fieldLabelClass } from './TextField';
import { UNDO_WINDOW_MS } from './Toast';

export interface PrizeEditorFormProps {
  prizes: ContestPrizes;
  onCancel: () => void;
  onSave: (prizes: ContestPrizes) => Promise<void>;
}

export interface PrizeEditorModalProps {
  isOpen: boolean;
  prizes: ContestPrizes;
  onClose: () => void;
  onSave: (prizes: ContestPrizes) => Promise<void>;
}

// Image d'un prix, ou icône de repli lorsqu'aucune image n'est définie
export function PrizeImage({
  src,
  alt,
  kind,
  className = 'w-full h-full object-contain'
}: {
  src: string;
  alt: string;
  kind: keyof ContestPrizes;
  className?: string;
}) {
  if (src) {
    return <img src={src} alt={alt} className={className} />;
  }
  const Icon = kind === 'best' ? Trophy : Gift;
  return <Icon className={kind === 'best' ? 'w-1/2 h-1/2 text-warning' : 'w-1/2 h-1/2 text-accent'} />;
}

function PrizeFields({
  kind,
  prize,
  onChange,
  onError
}: {
  kind: keyof ContestPrizes;
  prize: ContestPrize;
  onChange: (prize: ContestPrize) => void;
  onError: (message: string) => void;
}) {
  const label = kind === 'best' ? '1er prix : meilleur chrono' : 'Tirage au sort parmi tous les participants';

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      onChange({ ...prize, image: await resizeImageFile(file) });
    } catch (err) {
      console.error(err);
      onError('Impossible de lire cette image.');
    }
  };

  return (
    <fieldset className="@container space-y-2.5 p-3 sm:p-4 rounded-xl border border-app-card-border bg-app-surface-subtle">
      <legend className="px-1.5 text-xs font-bold text-app-primary-ink font-display">{label}</legend>

      <div className="flex items-start gap-3">
        <div className="w-20 h-20 rounded-lg bg-white p-1.5 border border-app-card-border flex items-center justify-center shrink-0 overflow-hidden">
          <PrizeImage src={prize.image} alt={prize.title} kind={kind} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="min-h-9 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary text-xs font-semibold text-app-text cursor-pointer transition-colors duration-150">
            <Upload size={13} aria-hidden="true" />
            <span>Choisir une image</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleImage} />
          </label>
          {prize.image && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-lg justify-start"
              onClick={() => onChange({ ...prize, image: '' })}
            >
              <ImageOff size={13} aria-hidden="true" />
              <span>Retirer l'image</span>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 @sm:grid-cols-3 gap-2">
        <div className="@sm:col-span-2 space-y-1">
          <label htmlFor={`prize-${kind}-title`} className={fieldLabelClass}>
            Nom du prix *
          </label>
          <input
            id={`prize-${kind}-title`}
            required
            type="text"
            value={prize.title}
            onChange={(e) => onChange({ ...prize, title: e.target.value })}
            className={`${fieldInputClass} rounded-lg`}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`prize-${kind}-value`} className={fieldLabelClass}>
            Valeur
          </label>
          <input
            id={`prize-${kind}-value`}
            type="text"
            value={prize.value}
            onChange={(e) => onChange({ ...prize, value: e.target.value })}
            placeholder="500 $"
            className={`${fieldInputClass} rounded-lg`}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor={`prize-${kind}-short`} className={fieldLabelClass}>
          Titre court
        </label>
        <input
          id={`prize-${kind}-short`}
          type="text"
          value={prize.shortTitle}
          onChange={(e) => onChange({ ...prize, shortTitle: e.target.value })}
          placeholder={prize.title}
          className={`${fieldInputClass} rounded-lg`}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor={`prize-${kind}-description`} className={fieldLabelClass}>
          Description
        </label>
        <textarea
          id={`prize-${kind}-description`}
          value={prize.description}
          onChange={(e) => onChange({ ...prize, description: e.target.value })}
          rows={2}
          className={`${fieldInputClass} rounded-lg`}
        />
      </div>
    </fieldset>
  );
}

export function PrizeEditorForm({ prizes, onCancel, onSave }: PrizeEditorFormProps) {
  const [draft, setDraft] = useState<ContestPrizes>(prizes);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftBeforeReset, setDraftBeforeReset] = useState<ContestPrizes | null>(null);

  useEffect(() => {
    setDraft(prizes);
    setError(null);
    setDraftBeforeReset(null);
  }, [prizes]);

  useEffect(() => {
    if (!draftBeforeReset) return;
    const timer = window.setTimeout(() => setDraftBeforeReset(null), UNDO_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [draftBeforeReset]);

  const handleSave = async () => {
    if (!draft.best.title.trim() || !draft.raffle.title.trim()) {
      setError('Chaque prix doit avoir un nom.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSave({
        best: { ...draft.best, title: draft.best.title.trim(), shortTitle: draft.best.shortTitle.trim() },
        raffle: { ...draft.raffle, title: draft.raffle.title.trim(), shortTitle: draft.raffle.shortTitle.trim() }
      });
      onCancel();
    } catch {
      setError("L'enregistrement des prix a échoué. Réessayez.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-xs font-semibold text-danger bg-danger-soft border border-danger-border rounded-xl px-3 py-2">
          {error}
        </p>
      )}

      <PrizeFields
        kind="best"
        prize={draft.best}
        onChange={(best) => setDraft((d) => ({ ...d, best }))}
        onError={setError}
      />
      <PrizeFields
        kind="raffle"
        prize={draft.raffle}
        onChange={(raffle) => setDraft((d) => ({ ...d, raffle }))}
        onError={setError}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-app-card-border">
        {draftBeforeReset ? (
          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => {
              setDraft(draftBeforeReset);
              setDraftBeforeReset(null);
            }}
            className="text-app-primary-ink border-app-primary-soft-border bg-app-primary-soft"
          >
            <Undo2 size={13} aria-hidden="true" />
            <span>Annuler la réinitialisation</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraftBeforeReset(draft);
              setDraft(DEFAULT_CONTEST_PRIZES);
            }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Prix par défaut</span>
          </Button>
        )}

        <div className="flex items-center gap-2 ml-auto">
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
            <span>Annuler</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void handleSave()}
            disabled={isSaving}
            aria-busy={isSaving}
          >
            {isSaving && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
            <span>{isSaving ? 'Enregistrement…' : 'Enregistrer'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function PrizeEditorModal({ isOpen, prizes, onClose, onSave }: PrizeEditorModalProps) {
  return createPortal(
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Prix du concours"
      icon={Gift}
      maxWidth="max-w-xl"
      id="prize-editor-title"
    >
      {isOpen && <PrizeEditorForm prizes={prizes} onCancel={onClose} onSave={onSave} />}
    </Modal>,
    document.body
  );
}
