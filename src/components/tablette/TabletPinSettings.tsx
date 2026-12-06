import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import type { EventSettings } from '../../types';
import { createPinLock, DEFAULT_PIN_CODE, getDeviceRole, isCustomPinLock, isValidPin, readEventPinLock, verifyPin } from '../../utils/modeLock';
import { showToast } from '../shared/Toast';
import Button from '../shared/Button';

interface TabletPinSettingsProps {
  event: EventSettings;
  onSave: (updated: EventSettings) => Promise<void>;
}

// Réglage du PC hôte : code à 4 chiffres qui protège la sortie d'un mode verrouillé sur les tablettes.
// Seule l'empreinte (sel + SHA-256) est enregistrée dans l'activité, puis envoyée aux tablettes par la synchro.
export default function TabletPinSettings({ event, onSave }: TabletPinSettingsProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = readEventPinLock(event);
  const hasPin = Boolean(lock);
  // Code personnalisé ? Les verrous d'avant la v1.9 n'ont pas le drapeau : on teste alors le code par défaut
  const [isCustom, setIsCustom] = useState(() => isCustomPinLock(lock));
  useEffect(() => {
    let cancelled = false;
    if (!lock) {
      setIsCustom(false);
    } else if (isCustomPinLock(lock)) {
      setIsCustom(true);
    } else {
      verifyPin(DEFAULT_PIN_CODE, lock)
        .then((isDefault) => !cancelled && setIsCustom(!isDefault))
        .catch(() => !cancelled && setIsCustom(false));
    }
    return () => {
      cancelled = true;
    };
  }, [lock?.sel, lock?.empreinte, lock?.custom]);
  // Le code par défaut n'est affiché que sur le PC hôte, jamais sur une tablette
  const showDefaultHint = getDeviceRole() === 'hote' && !isCustom;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPin(code)) {
      setError('Le code doit compter exactement 4 chiffres.');
      return;
    }
    setSaving(true);
    try {
      const verrouillage = await createPinLock(code, true);
      await onSave({ ...event, extraData: { ...(event.extraData || {}), verrouillage } });
      setCode('');
      setError('');
      showToast('Code de déverrouillage enregistré et envoyé aux tablettes connectées.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer le code.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-app-surface-subtle border border-app-card-border p-3.5 rounded-xl space-y-2" noValidate>
      <label htmlFor="tablet-pin" className="flex items-center gap-1.5 text-xs font-semibold text-app-text">
        <KeyRound size={13} className="text-app-primary-ink" aria-hidden="true" />
        Code de déverrouillage des tablettes
      </label>
      <div className="flex gap-2">
        <input
          id="tablet-pin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          pattern="[0-9]*"
          maxLength={4}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, '').slice(0, 4));
            setError('');
          }}
          placeholder={hasPin && isCustom ? '••••' : '4 chiffres'}
          aria-describedby="tablet-pin-help"
          className="flex-grow min-w-0 bg-app-input border border-app-input-border rounded-lg px-3 py-2 text-app-text text-sm font-mono tracking-wide focus:outline-none focus:border-app-primary-ink"
        />
        <Button type="submit" size="sm" variant="primary" className="rounded-lg" disabled={saving}>
          {isCustom ? 'Changer' : 'Définir'}
        </Button>
      </div>
      <p id="tablet-pin-help" className="text-micro text-app-text-muted">
        {showDefaultHint
          ? "Code actuel : 0000 par défaut. Changez-le avant d'ouvrir l'événement."
          : 'Un code personnalisé protège cette activité.'}
      </p>
      {error && <p role="alert" className="text-xs font-bold text-danger">{error}</p>}
    </form>
  );
}
