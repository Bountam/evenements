import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Check,
  MapPin,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  EventSettings,
  EventStatus,
  EventType,
  PartnerLogo
} from '../../types';
import { MATRICES_LIST, type MatrixDetails } from '../MatrixSelector';
import { defaultStatusForDate, EVENT_STATUS_LABELS, todayIsoDate } from '../../utils/eventStatus';
import { showToast } from '../shared/Toast';
import Modal from '../shared/Modal';
import Card from '../shared/Card';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

export interface EventCreationPanelProps {
  onCancel: () => void;
  onCreateEvent: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  /** Raccourci discret vers le pôle Données & Impact pour importer un fichier ou Restarters */
  onOpenImportHub?: () => void;
  /** Réservé au wrapper Modal temporaire pour éviter un double cadre. */
  embeddedInModal?: boolean;
}

interface EventCreationWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateEvent: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  onImportEvent?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenImportHub?: () => void;
}

function compressImage(file: File, maxWidth: number, maxHeight: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > maxWidth) {
          height *= maxWidth / width;
          width = maxWidth;
        }
        if (height > maxHeight) {
          width *= maxHeight / height;
          height = maxHeight;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Contexte Canvas 2D indisponible'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}

export function EventCreationPanel({
  onCancel,
  onCreateEvent,
  onOpenImportHub,
  embeddedInModal = false
}: EventCreationPanelProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedType, setSelectedType] = useState<EventType | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => todayIsoDate());
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<EventStatus>('en_cours');
  const [statusTouched, setStatusTouched] = useState(false);
  const [place, setPlace] = useState('');
  const [partner, setPartner] = useState('');
  const [partnerLogos, setPartnerLogos] = useState<PartnerLogo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const resetForm = () => {
    setStep(1);
    setSelectedType(null);
    setName('');
    const today = todayIsoDate();
    setDate(today);
    setStatus(defaultStatusForDate(today));
    setStatusTouched(false);
    setLocation('');
    setPlace('');
    setPartner('');
    setPartnerLogos([]);
    setErrors({});
  };

  const handleCancel = () => {
    resetForm();
    onCancel();
  };

  const handlePickType = (matrix: MatrixDetails) => {
    setSelectedType(matrix.type);
    setErrors((prev) => ({ ...prev, type: '' }));
    if (!name.trim()) {
      setName(`${matrix.title} - ${new Date().toLocaleDateString('fr-CA', { month: 'short', year: 'numeric' })}`);
    }
    setStep(2);
  };

  const validateStep2 = (): boolean => {
    const next: Record<string, string> = {};
    if (!selectedType) next.type = "Choisissez un type d'activité.";
    if (!name.trim()) next.name = "Le nom de l'événement est requis.";
    if (!location.trim()) next.location = 'La ville ou municipalité est requise.';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      showToast(Object.values(next)[0], 'error');
      document.getElementById(next.name ? 'eventName' : 'eventLocation')?.focus();
      return false;
    }
    return true;
  };

  const submitCreation = () => {
    if (!validateStep2()) return;
    onCreateEvent({
      name: name.trim(),
      type: selectedType!,
      date,
      location: location.trim(),
      status,
      partner: partner.trim() || undefined,
      place: place.trim() || undefined,
      extraData: {
        partnerLogos
      }
    });
    resetForm();
  };

  const handleAddLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const nextLogos = [...partnerLogos];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const data =
          file.size > 800 * 1024
            ? await compressImage(file, 400, 200, 0.75)
            : await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (ev) => resolve(String(ev.target?.result || ''));
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
        if (data) {
          nextLogos.push({
            id: 'logo-' + Math.random().toString(36).substring(2, 11),
            name: file.name.split('.')[0] || 'Partenaire',
            type: file.size > 800 * 1024 ? 'image/jpeg' : file.type,
            data
          });
        }
      } catch {
        showToast("Impossible de lire l'une des images sélectionnées.", 'warning');
      }
    }
    setPartnerLogos(nextLogos);
    e.target.value = '';
  };

  const activeMatrix = MATRICES_LIST.find((m) => m.type === selectedType);
  const terrainMatrices = MATRICES_LIST.filter((m) => m.family === 'terrain');
  const formationMatrices = MATRICES_LIST.filter((m) => m.family === 'formation');

  const stepLabel =
    step === 1
      ? "Type d'activité"
      : step === 2
        ? 'Essentiel'
        : 'Options & Partenaires';

  const content = (
    <div className="@container space-y-4">
      {!embeddedInModal && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-app-card-border">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="subtle" size="sm" onClick={handleCancel}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Événements</span>
            </Button>
            <h2 className="font-display font-bold text-base sm:text-lg text-app-text text-balance">
              {stepLabel}
            </h2>
          </div>
          <Badge tone="primary">Étape {step} / 3</Badge>
        </div>
      )}

      {step === 1 && (
        <div role="radiogroup" aria-label="Choisir le type d'activité" className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-app-text-muted">Terrain &amp; réparation</p>
            <div className="grid grid-cols-1 @md:grid-cols-3 gap-2.5">
              {terrainMatrices.map((matrix) => {
                const Icon = matrix.icon;
                const selected = selectedType === matrix.type;
                return (
                  <button
                    key={matrix.type}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    title={matrix.description}
                    onClick={() => handlePickType(matrix)}
                    className={`min-h-14 p-3.5 rounded-xl border text-left flex items-center gap-3 cursor-pointer transition-colors duration-150 ${
                      selected
                        ? 'bg-app-primary-soft/70 border-2 border-primary'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <span className="p-2 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink shrink-0">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="font-display font-bold text-sm text-app-text leading-tight text-balance min-w-0 break-words">
                      {matrix.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-app-text-muted">Formations, ateliers &amp; conférences</p>
            <div className="grid grid-cols-1 @sm:grid-cols-2 gap-2.5">
              {formationMatrices.map((matrix) => {
                const Icon = matrix.icon;
                const selected = selectedType === matrix.type;
                return (
                  <button
                    key={matrix.type}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    title={matrix.description}
                    onClick={() => handlePickType(matrix)}
                    className={`min-h-12 p-3 rounded-xl border text-left flex items-center gap-3 cursor-pointer transition-colors duration-150 ${
                      selected
                        ? 'bg-app-primary-soft/70 border-2 border-primary'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <span className="p-2 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink shrink-0">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="font-display font-bold text-sm text-app-text leading-tight text-balance min-w-0 break-words">
                      {matrix.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          {activeMatrix && (
            <div className="flex items-center gap-2">
              <Badge tone={activeMatrix.badgeTone}>{activeMatrix.title}</Badge>
            </div>
          )}

          <div className="grid grid-cols-1 @md:grid-cols-3 gap-3">
            <div className="space-y-1 @md:col-span-2">
              <label htmlFor="eventName" className={fieldLabelClass}>
                Nom de l'événement <span className="text-app-primary-ink">*</span>
              </label>
              <input
                id="eventName"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((prev) => ({ ...prev, name: '' }));
                }}
                placeholder="Ex. Réparothon UQAM Printemps"
                className={fieldInputClass}
              />
              {errors.name && <span className="text-danger text-xs font-semibold block">{errors.name}</span>}
            </div>

            <div className="space-y-1">
              <label htmlFor="eventDate" className={fieldLabelClass}>
                Date <span className="text-app-primary-ink">*</span>
              </label>
              <input
                id="eventDate"
                type="date"
                value={date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDate(nextDate);
                  if (!statusTouched) setStatus(defaultStatusForDate(nextDate));
                }}
                className={fieldInputClass}
              />
            </div>

            <div className="space-y-1 @md:col-span-3">
              <label htmlFor="eventLocation" className={fieldLabelClass}>
                Ville / Municipalité <span className="text-app-primary-ink">*</span>
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none" size={15} aria-hidden="true" />
                <input
                  id="eventLocation"
                  type="text"
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setErrors((prev) => ({ ...prev, location: '' }));
                  }}
                  placeholder="Ex. Montréal, QC"
                  className={`${fieldInputClass} pl-9`}
                />
              </div>
              {errors.location && <span className="text-danger text-xs font-semibold block">{errors.location}</span>}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className={fieldLabelClass}>État de départ</span>
            <div className="grid grid-cols-2 gap-2">
              {(['en_cours', 'a_venir'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStatus(s);
                    setStatusTouched(true);
                  }}
                  className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors duration-150 ${
                    status === s
                      ? 'bg-primary text-secondary border-primary font-bold'
                      : 'bg-app-surface-subtle text-app-text border-app-card-border'
                  }`}
                >
                  {EVENT_STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 @sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="eventPlace" className={fieldLabelClass}>
                Lieu spécifique
              </label>
              <div className="relative">
                <Building className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none" size={15} aria-hidden="true" />
                <input
                  id="eventPlace"
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Ex. Bibliothèque centrale, local A-100"
                  className={`${fieldInputClass} pl-9`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="eventPartner" className={fieldLabelClass}>
                Partenaire coorganisateur
              </label>
              <input
                id="eventPartner"
                type="text"
                value={partner}
                onChange={(e) => setPartner(e.target.value)}
                placeholder="Ex. Cégep du Vieux Montréal"
                className={fieldInputClass}
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className={fieldLabelClass}>Logos des partenaires</span>
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="wizardPartnerLogos"
                className="min-h-11 px-3.5 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border text-app-text text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
              >
                <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Ajouter des logos</span>
                <input
                  id="wizardPartnerLogos"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleAddLogo}
                  className="hidden"
                />
              </label>
              {partnerLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="relative h-12 w-20 rounded-xl border border-app-card-border bg-white flex items-center justify-center p-1 overflow-hidden"
                >
                  <img src={logo.data} alt={logo.name} className="max-h-full max-w-full object-contain" />
                  <button
                    type="button"
                    aria-label={`Supprimer ${logo.name}`}
                    onClick={() => setPartnerLogos((prev) => prev.filter((l) => l.id !== logo.id))}
                    className="absolute top-0.5 right-0.5 p-1 rounded-md bg-danger text-white cursor-pointer"
                  >
                    <Trash2 size={11} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pied d'actions par étape */}
      <div className="pt-3 border-t border-app-card-border">
        {step === 1 ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            {onOpenImportHub ? (
              <Button variant="subtle" size="md" onClick={onOpenImportHub}>
                <Upload size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Importer depuis Odoo ou Restarters</span>
              </Button>
            ) : (
              <span />
            )}
            <Button variant="secondary" size="md" onClick={handleCancel}>
              Annuler
            </Button>
          </div>
        ) : step === 2 ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Button variant="subtle" size="md" onClick={() => setStep(1)}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Type</span>
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  if (validateStep2()) setStep(3);
                }}
              >
                <SlidersHorizontal size={15} className="text-app-primary-ink" aria-hidden="true" />
                <span>Options</span>
              </Button>
              <Button variant="primary" size="md" data-primary-action onClick={submitCreation}>
                <span>Créer l'activité</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Button variant="subtle" size="md" onClick={() => setStep(2)}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Retour</span>
            </Button>
            <Button variant="primary" size="md" data-primary-action onClick={submitCreation}>
              <Check size={15} aria-hidden="true" />
              <span>Lancer l'activité</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  if (embeddedInModal) return content;

  return <Card padding="md">{content}</Card>;
}

/** @deprecated Conservé temporairement jusqu'au nettoyage d'App.tsx (refonte v1.15.0 sans modales). */
export default function EventCreationWizard({
  isOpen,
  onClose,
  onCreateEvent,
  onOpenImportHub
}: EventCreationWizardProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Nouvel événement"
      maxWidth="max-w-3xl"
    >
      {isOpen && (
        <EventCreationPanel
          onCancel={onClose}
          onCreateEvent={(settings) => {
            onCreateEvent(settings);
            onClose();
          }}
          onOpenImportHub={onOpenImportHub}
          embeddedInModal
        />
      )}
    </Modal>
  );
}
