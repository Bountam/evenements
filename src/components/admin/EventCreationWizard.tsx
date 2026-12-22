import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Check,
  ChevronDown,
  Globe,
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
  PartnerLogo,
  RestartersUpcomingEvent
} from '../../types';
import { MATRICES_LIST, type MatrixDetails } from '../MatrixSelector';
import { defaultStatusForDate, EVENT_STATUS_LABELS, todayIsoDate } from '../../utils/eventStatus';
import {
  fetchRestartersGroupEvents,
  getRestartersGroupId,
  splitUpcomingAndRecentEvents
} from '../../services/restartersService';
import { fileAccept } from '../../native/android';
import { buildXlsxBlob } from '../../utils/excel';
import { downloadOdooExampleXlsx } from '../../utils/odooEventExchange';
import { saveFile } from '../../utils/saveFile';
import { showToast } from '../shared/Toast';
import Modal from '../shared/Modal';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import ScrollZone from '../shared/ScrollZone';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

interface EventCreationWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateEvent: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  onImportEvent: (e: React.ChangeEvent<HTMLInputElement>) => void;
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

async function downloadImportExample(format: 'json' | 'csv' | 'xlsx') {
  if (format === 'json') {
    const content = JSON.stringify(
      {
        event: {
          id: 'evt-exemple-json',
          name: 'Réparothon Démo JSON',
          type: 'reparothon',
          date: todayIsoDate(),
          location: 'Montréal, QC',
          partner: 'Insertech'
        },
        tickets: [],
        technicians: []
      },
      null,
      2
    );
    await saveFile('exemple_import_evenement.json', new Blob([content], { type: 'application/json' }));
    return;
  }
  if (format === 'csv') {
    const content =
      "Nom visiteur;Courriel visiteur;Nom de l'appareil;Catégorie;Système d'exploitation;Diagnostic;Technicien;Table Technicien;Statut;Remarques de résolution;Poids (kg)\nLuka Leduc;luka@exemple.com;Dell Latitude 5490;laptop;windows;Le clavier ne fonctionne pas;Gabriel Roy;Table 3;repare;Clavier remplacé;1.6";
    await saveFile('exemple_import_evenement.csv', new Blob([content], { type: 'text/csv' }));
    return;
  }
  const blob = await buildXlsxBlob([
    {
      name: 'Diagnostics',
      rows: [
        ["Nom visiteur", "Courriel visiteur", "Nom de l'appareil", "Catégorie", "Système d'exploitation", "Diagnostic", "Technicien", "Table Technicien", "Statut", "Remarques de résolution", "Poids (kg)"],
        ["Luka Leduc", "luka@exemple.com", "Dell Latitude 5490", "laptop", "windows", "Le clavier ne fonctionne pas", "Gabriel Roy", "Table 3", "repare", "Clavier remplacé", 1.6]
      ]
    }
  ]);
  await saveFile('exemple_import_evenement.xlsx', blob);
}

export default function EventCreationWizard({
  isOpen,
  onClose,
  onCreateEvent,
  onImportEvent
}: EventCreationWizardProps) {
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
  const [restartersEventId, setRestartersEventId] = useState<number | null>(null);
  const [showRestartersPicker, setShowRestartersPicker] = useState(false);
  const [loadingRestartersEvents, setLoadingRestartersEvents] = useState(false);
  const [restartersEvents, setRestartersEvents] = useState<RestartersUpcomingEvent[]>([]);
  const [restartersImportType, setRestartersImportType] = useState<'reparothon' | 'install_fest_linux'>('reparothon');
  const [showPastRestartersEvents, setShowPastRestartersEvents] = useState(false);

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
    setRestartersEventId(null);
    setShowRestartersPicker(false);
    setShowPastRestartersEvents(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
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
        partnerLogos,
        ...(restartersEventId
          ? { restartersEventId, restartersGroupId: getRestartersGroupId() }
          : {})
      }
    });
    resetForm();
    onClose();
  };

  const handleOpenRestartersPicker = async () => {
    setShowRestartersPicker(true);
    setLoadingRestartersEvents(true);
    try {
      const list = await fetchRestartersGroupEvents(getRestartersGroupId());
      setRestartersEvents(list);
      if (list.length === 0) {
        showToast('Aucun événement trouvé pour ce groupe sur Restarters.net.', 'info');
      }
    } catch {
      setRestartersEvents([]);
      showToast('Restarters.net injoignable (mode hors-ligne ?).', 'warning');
    } finally {
      setLoadingRestartersEvents(false);
    }
  };

  const handlePickRestartersEvent = (ev: RestartersUpcomingEvent) => {
    const isoDate = ev.start && /^\d{4}-\d{2}-\d{2}/.test(ev.start)
      ? ev.start.slice(0, 10)
      : todayIsoDate();
    setSelectedType(restartersImportType);
    setName(ev.title.trim() || 'Réparothon Insertech');
    setDate(isoDate);
    setStatus(defaultStatusForDate(isoDate));
    setStatusTouched(false);
    setLocation(ev.location?.trim() || 'Montréal, QC');
    setPlace(ev.location?.trim() || '');
    setPartner('Insertech');
    setRestartersEventId(ev.id);
    setShowRestartersPicker(false);
    setStep(2);
    showToast(`Événement Restarters #${ev.id} importé pour vérification.`, 'success');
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

  const stepTitle =
    step === 1
      ? "Étape 1 / 3 • Type d'activité"
      : step === 2
        ? 'Étape 2 / 3 • Essentiel'
        : 'Étape 3 / 3 • Options & Partenaires';

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={stepTitle}
      maxWidth="max-w-3xl"
      footer={
        step === 1 ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="wizardImportSelector"
                className="min-h-10 px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border text-app-text hover:border-app-primary-soft-border text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
              >
                <Upload size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Importer (Odoo, Excel, JSON)</span>
                <input
                  id="wizardImportSelector"
                  type="file"
                  accept={fileAccept('.xlsx,.xls,.csv,.json,.md,.tex,.latex')}
                  onChange={(e) => {
                    onImportEvent(e);
                    onClose();
                  }}
                  className="hidden"
                />
              </label>
              <Button
                variant="subtle"
                size="sm"
                data-testid="btn-download-odoo-example"
                onClick={() => void downloadOdooExampleXlsx()}
              >
                <span>Modèle Odoo</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="btn-import-restarters-event"
                onClick={() =>
                  showRestartersPicker
                    ? setShowRestartersPicker(false)
                    : void handleOpenRestartersPicker()
                }
              >
                <Globe size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>
                  {showRestartersPicker ? 'Retour aux types' : 'Importer depuis Restarters'}
                </span>
              </Button>
            </div>
            <Button variant="secondary" size="md" onClick={handleClose}>
              Annuler
            </Button>
          </div>
        ) : step === 2 ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Button variant="subtle" size="md" onClick={() => setStep(1)}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Type</span>
            </Button>
            <div className="flex items-center gap-2">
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
          <div className="w-full flex items-center justify-between gap-2">
            <Button variant="subtle" size="md" onClick={() => setStep(2)}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Retour</span>
            </Button>
            <Button variant="primary" size="md" data-primary-action onClick={submitCreation}>
              <Check size={15} aria-hidden="true" />
              <span>Lancer l'activité</span>
            </Button>
          </div>
        )
      }
    >
      {step === 1 && showRestartersPicker && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-app-text">
                Calendrier Restarters.net (groupe #{getRestartersGroupId()})
              </p>
              <p className="text-xs text-app-text-muted">
                Choisissez le type local puis cliquez sur un événement pour pré-remplir la fiche.
              </p>
            </div>
            <div className="flex gap-1.5">
              {(['reparothon', 'install_fest_linux'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRestartersImportType(t)}
                  className={`min-h-9 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    restartersImportType === t
                      ? 'bg-primary text-secondary border-primary'
                      : 'bg-app-surface-subtle text-app-text border-app-card-border'
                  }`}
                >
                  {t === 'reparothon' ? 'Réparothon' : 'Install Fest Linux'}
                </button>
              ))}
            </div>
          </div>

          {loadingRestartersEvents ? (
            <p className="py-8 text-center text-xs text-app-text-muted">
              Chargement des événements Restarters.net…
            </p>
          ) : (
            (() => {
              const { upcoming, recent } = splitUpcomingAndRecentEvents(restartersEvents);
              const visibleRecent = showPastRestartersEvents ? recent.slice(0, 15) : [];
              return (
                <ScrollZone className="max-h-72 space-y-2 pr-1">
                  {upcoming.length > 0 && (
                    <p className="text-micro font-bold uppercase text-app-primary-ink">
                      À venir ({upcoming.length})
                    </p>
                  )}
                  {upcoming.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      data-testid={`restarters-event-pick-${ev.id}`}
                      onClick={() => handlePickRestartersEvent(ev)}
                      className="w-full p-3 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-display font-bold text-sm text-app-text block truncate">
                          {ev.title}
                        </span>
                        <span className="text-xs text-app-text-muted block truncate">
                          {ev.start.slice(0, 10)} • {ev.location}
                        </span>
                      </div>
                      <Badge tone="info">#{ev.id}</Badge>
                    </button>
                  ))}

                  {recent.length > 0 && (
                    <div className="pt-1 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowPastRestartersEvents((v) => !v)}
                        className="text-xs font-semibold text-app-primary-ink inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronDown
                          size={14}
                          className={showPastRestartersEvents ? 'rotate-180 transition-transform' : 'transition-transform'}
                          aria-hidden="true"
                        />
                        <span>
                          {showPastRestartersEvents
                            ? 'Masquer les événements récents'
                            : `Voir les événements récents (${Math.min(recent.length, 15)})`}
                        </span>
                      </button>
                      {visibleRecent.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          data-testid={`restarters-event-pick-${ev.id}`}
                          onClick={() => handlePickRestartersEvent(ev)}
                          className="w-full p-3 rounded-xl bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="font-display font-bold text-sm text-app-text block truncate">
                              {ev.title}
                            </span>
                            <span className="text-xs text-app-text-muted block truncate">
                              {ev.start.slice(0, 10)} • {ev.location}
                            </span>
                          </div>
                          <Badge tone="neutral">#{ev.id}</Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  {upcoming.length === 0 && recent.length === 0 && (
                    <p className="py-6 text-center text-xs text-app-text-muted">
                      Aucun événement disponible.
                    </p>
                  )}
                </ScrollZone>
              );
            })()
          )}
        </div>
      )}

      {step === 1 && !showRestartersPicker && (
        <div role="radiogroup" aria-label="Choisir le type d'activité" className="@container space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-app-text-muted">Activités terrain & réparation</p>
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
                    onClick={() => handlePickType(matrix)}
                    className={`p-3.5 rounded-xl border text-left flex items-start gap-3 cursor-pointer transition-colors duration-150 ${
                      selected
                        ? 'bg-app-primary-soft/70 border-2 border-primary'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <span className="p-2 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink shrink-0">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="font-display font-bold text-sm text-app-text block leading-tight">
                        {matrix.title}
                      </span>
                      <span className="text-micro text-app-text-muted line-clamp-2 mt-0.5 block">
                        {matrix.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-app-text-muted">Formations, ateliers & conférences</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {formationMatrices.map((matrix) => {
                const Icon = matrix.icon;
                const selected = selectedType === matrix.type;
                return (
                  <button
                    key={matrix.type}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handlePickType(matrix)}
                    className={`p-3 rounded-xl border text-left flex items-center gap-3 cursor-pointer transition-colors duration-150 ${
                      selected
                        ? 'bg-app-primary-soft/70 border-2 border-primary'
                        : 'bg-app-surface-subtle border-app-card-border hover:border-app-primary-soft-border'
                    }`}
                  >
                    <span className="p-2 rounded-lg bg-app-card border border-app-card-border text-app-primary-ink shrink-0">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="font-display font-bold text-sm text-app-text leading-tight">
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
        <div className="@container space-y-4">
          {activeMatrix && (
            <div className="flex items-center justify-between gap-2">
              <Badge tone={activeMatrix.badgeTone}>{activeMatrix.title}</Badge>
              <span className="text-micro text-app-text-muted">Nom, date et ville suffisent</span>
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

            <div className="space-y-1 sm:col-span-3">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                className="min-h-10 px-3.5 py-2 rounded-xl bg-app-surface-subtle border border-app-card-border text-app-text text-xs font-semibold cursor-pointer inline-flex items-center gap-2"
              >
                <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
                <span>Ajouter des logos</span>
                <input
                  id="wizardPartnerLogos"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleAddLogo}
                  className="sr-only"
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

          <div className="pt-2 border-t border-app-card-border space-y-2">
            <span className={fieldLabelClass}>Gabarits d'import</span>
            <div className="flex flex-wrap gap-1.5">
              {(['json', 'csv', 'xlsx'] as const).map((fmt) => (
                <Button key={fmt} size="sm" variant="secondary" onClick={() => void downloadImportExample(fmt)}>
                  {fmt.toUpperCase()}
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
