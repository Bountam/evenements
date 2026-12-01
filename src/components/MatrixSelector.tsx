import React, { useState } from 'react';
import { EventType, EventSettings, PartnerLogo } from '../types';
import {
  Wrench, GraduationCap, Users, Heart, Timer,
  Terminal, Presentation, MessageSquare, MapPin, Building, Plus, ArrowRight, Upload, Trash2, ChevronDown
} from 'lucide-react';
import { showToast } from './shared/Toast';
import { saveFile } from '../utils/saveFile';
import { fileAccept } from '../native/android';
import Card from './shared/Card';
import Badge, { type BadgeTone } from './shared/Badge';
import Button from './shared/Button';
import { fieldInputClass, fieldLabelClass } from './shared/TextField';

interface MatrixSelectorProps {
  onCreateEvent: (settings: Omit<EventSettings, 'id' | 'createdAt'>) => void;
  onImportEvent: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export interface MatrixDetails {
  type: EventType;
  title: string;
  description: string;
  icon: React.ComponentType<any>;
  badgeColor: string;
  badgeTone: BadgeTone;
  family: 'terrain' | 'formation';
}

export const MATRICES_LIST: MatrixDetails[] = [
  {
    type: 'reparothon',
    title: 'Réparothon',
    description: "Événement communautaire de diagnostic et réparation d'appareils pour prolonger leur durée de vie.",
    icon: Wrench,
    badgeColor: 'bg-app-primary-soft text-app-primary-ink border border-app-primary-soft-border',
    badgeTone: 'primary',
    family: 'terrain'
  },
  {
    type: 'kiosque_concours',
    title: 'Kiosque-concours : Assemblage',
    description: "Défi chronométré de démontage et remontage de PC portable, suivi d'un tirage au sort.",
    icon: Timer,
    badgeColor: 'bg-warning-soft text-warning border border-warning-border',
    badgeTone: 'warning',
    family: 'terrain'
  },
  {
    type: 'install_fest_linux',
    title: 'Install Fest : Linux',
    description: "Aide à l'installation et à la configuration du système libre Linux sur les ordinateurs des visiteurs.",
    icon: Terminal,
    badgeColor: 'bg-info-soft text-info border border-info-border',
    badgeTone: 'info',
    family: 'terrain'
  },
  {
    type: 'formation_reparothon',
    title: 'Formation Réparothon',
    description: 'Apprendre les aspects logistiques, promotionnels et techniques pour organiser vos Réparothons.',
    icon: GraduationCap,
    badgeColor: 'bg-info-soft text-info border border-info-border',
    badgeTone: 'info',
    family: 'formation'
  },
  {
    type: 'fresque_numerique',
    title: 'Fresque du Numérique',
    description: 'Atelier collaboratif et créatif pour sensibiliser aux impacts environnementaux du numérique.',
    icon: Users,
    badgeColor: 'bg-accent-soft text-accent border border-accent-border',
    badgeTone: 'accent',
    family: 'formation'
  },
  {
    type: 'prolonger_vie_ordi',
    title: "Prolonger la vie d'un ordinateur",
    description: "Conseils pratiques d'entretien matériel et logiciel pour éviter de changer d'ordinateur trop tôt.",
    icon: Heart,
    badgeColor: 'bg-danger-soft text-danger border border-danger-border',
    badgeTone: 'danger',
    family: 'formation'
  },
  {
    type: 'conference_pollution',
    title: 'Conférence : Pollution Numérique',
    description: 'Conférence et échanges sur la sobriété numérique et la réalité écologique de nos outils.',
    icon: Presentation,
    badgeColor: 'bg-warning-soft text-warning border border-warning-border',
    badgeTone: 'warning',
    family: 'formation'
  },
  {
    type: 'communaute_pratique',
    title: 'Communauté de pratique',
    description: "Échanges et partage d'expertise entre passionnés et acteurs de la réparation et du réemploi.",
    icon: MessageSquare,
    badgeColor: 'bg-neutral text-app-text-muted border border-app-card-border',
    badgeTone: 'neutral',
    family: 'formation'
  }
];

export default function MatrixSelector({ onCreateEvent, onImportEvent }: MatrixSelectorProps) {
  const [selectedType, setSelectedType] = useState<EventType | null>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [partner, setPartner] = useState('');
  const [place, setPlace] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [partnerLogos, setPartnerLogos] = useState<PartnerLogo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const compressImage = (file: File, maxWidth: number, maxHeight: number, quality: number): Promise<string> => {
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
            reject(new Error("Impossible d'obtenir le contexte Canvas 2D"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        };
        img.onerror = (err) => reject(err);
      };
      reader.onerror = (err) => reject(err);
    });
  };

  const handleAddLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newLogos: PartnerLogo[] = [...partnerLogos];
    let hadError = false;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let base64Data = '';

      if (file.size > 800 * 1024) {
        try {
          base64Data = await compressImage(file, 400, 200, 0.75);
        } catch (err) {
          console.error('Erreur compression logo:', err);
          hadError = true;
          continue;
        }
      } else {
        try {
          base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (evt) => resolve(evt.target?.result as string);
            reader.onerror = (err) => reject(err);
            reader.readAsDataURL(file);
          });
        } catch (err) {
          console.error('Erreur lecture logo:', err);
          hadError = true;
          continue;
        }
      }

      if (base64Data) {
        newLogos.push({
          id: 'logo-' + Math.random().toString(36).substring(2, 11),
          name: file.name.split('.')[0] || 'Partenaire',
          type: file.size > 800 * 1024 ? 'image/jpeg' : file.type,
          data: base64Data
        });
      }
    }

    if (hadError) {
      setErrors((prev) => ({ ...prev, logo: "Certaines images volumineuses n'ont pas pu être traitées." }));
    } else {
      setErrors((prev) => ({ ...prev, logo: '' }));
    }

    setPartnerLogos(newLogos);
    e.target.value = '';
  };

  const handleRemoveLogo = (id: string) => {
    setPartnerLogos((prev) => prev.filter((l) => l.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};

    if (!selectedType) newErrors.type = "Veuillez sélectionner un type d'activité.";
    if (!name.trim()) newErrors.name = "Le nom de l'événement est requis.";
    if (!location.trim()) newErrors.location = 'La ville ou municipalité est requise.';

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      showToast(Object.values(newErrors)[0], 'error');
      const target = newErrors.type
        ? document.querySelector<HTMLElement>('[role="radiogroup"]')
        : document.getElementById(newErrors.name ? 'eventName' : 'eventLocation');
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!newErrors.type) target?.focus({ preventScroll: true });
      return;
    }

    onCreateEvent({
      name: name.trim(),
      type: selectedType!,
      date,
      location: location.trim(),
      partner: partner.trim() || undefined,
      place: place.trim() || undefined,
      extraData: {
        partnerLogos
      }
    });
  };

  const downloadImportExample = async (format: 'json' | 'csv' | 'md' | 'tex' | 'xlsx') => {
    let content = '';
    let fileName = '';
    let mimeType = 'text/plain';

    if (format === 'json') {
      fileName = 'exemple_import_evenement.json';
      mimeType = 'application/json';
      content = JSON.stringify({
        event: {
          id: 'evt-exemple-json',
          name: 'Réparothon Démo JSON',
          type: 'reparothon',
          date: '2026-07-15',
          location: 'Montréal, QC',
          partner: 'Insertech',
          place: 'Bibliothèque Centrale',
          extraData: {
            partnerLogos: []
          }
        },
        tickets: [
          {
            id: 'tkt-1',
            eventId: 'evt-exemple-json',
            visitorName: 'Luka Leduc',
            visitorEmail: 'luka@exemple.com',
            objectName: 'Dell Latitude 5490',
            objectCategory: 'laptop',
            operatingSystem: 'windows',
            initialDiagnosis: 'Le clavier ne fonctionne pas',
            status: 'repare',
            assignedTechId: 'tech-1',
            assignedTechName: 'Gabriel Roy',
            resultRemarks: 'Clavier remplacé avec succès',
            weightKg: 1.6,
            createdAt: Date.now(),
            updatedAt: Date.now()
          }
        ],
        technicians: [
          {
            id: 'tech-1',
            eventId: 'evt-exemple-json',
            name: 'Gabriel Roy',
            specialties: ['laptop'],
            softwareSpecialties: ['windows'],
            status: 'libre',
            currentTicketId: null,
            tableNumber: 'Table 3',
            createdAt: Date.now()
          }
        ]
      }, null, 2);
    } else if (format === 'csv') {
      fileName = 'exemple_import_evenement.csv';
      mimeType = 'text/csv';
      content = "Nom visiteur;Courriel visiteur;Nom de l'appareil;Catégorie;Système d'exploitation;Diagnostic;Technicien;Table Technicien;Statut;Remarques de résolution;Poids (kg)\nLuka Leduc;luka@exemple.com;Dell Latitude 5490;laptop;windows;Le clavier ne fonctionne pas;Gabriel Roy;Table 3;repare;Clavier remplacé avec succès;1.6\nSophie Côté;;Samsung S20;cellulaire;aucun;Écran fissuré;;;en_attente;;0.2";
    } else if (format === 'md') {
      fileName = 'exemple_import_evenement.md';
      mimeType = 'text/markdown';
      content = `# Réparothon Démo Markdown\n**Date :** 2026-07-15\n**Lieu :** Montréal, QC\n**Type :** reparothon\n**Partenaire :** Insertech\n**Lieu spécifique :** Bibliothèque Centrale\n\n| Nom visiteur | Courriel visiteur | Nom de l'appareil | Catégorie | Système d'exploitation | Diagnostic | Technicien | Table Technicien | Statut | Remarques de résolution | Poids (kg) |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n| Luka Leduc | luka@exemple.com | Dell Latitude 5490 | laptop | windows | Le clavier ne fonctionne pas | Gabriel Roy | Table 3 | repare | Clavier remplacé avec succès | 1.6 |\n| Sophie Côté | | Samsung S20 | cellulaire | aucun | Écran fissuré | | | en_attente | | 0.2 |\n`;
    } else if (format === 'tex') {
      fileName = 'exemple_import_evenement.tex';
      mimeType = 'application/x-tex';
      content = `\\documentclass{article}\n\\begin{document}\n\\title{Réparothon Démo LaTeX}\n\\date{2026-07-15}\n\\section{Lieu : Montréal, QC, Lieu spécifique : Bibliothèque Centrale, Partenaire : Insertech}\n\n\\subsection{Liste des diagnostics}\n\\begin{tabular}{l l l l l l l l l l l}\nLuka Leduc & luka@exemple.com & Dell Latitude 5490 & laptop & windows & Le clavier ne fonctionne pas & Gabriel Roy & Table 3 & repare & Clavier remplacé avec succès & 1.6 \\\\\nSophie Côté & & Samsung S20 & cellulaire & aucun & Écran fissuré & & & en_attente & & 0.2 \\\\\n\\end{tabular}\n\\end{document}\n`;
    } else if (format === 'xlsx') {
      try {
        const ws_data = [
          ["Nom visiteur", "Courriel visiteur", "Nom de l'appareil", "Catégorie", "Système d'exploitation", "Diagnostic", "Technicien", "Table Technicien", "Statut", "Remarques de résolution", "Poids (kg)"],
          ["Luka Leduc", "luka@exemple.com", "Dell Latitude 5490", "laptop", "windows", "Le clavier ne fonctionne pas", "Gabriel Roy", "Table 3", "repare", "Clavier remplacé avec succès", 1.6],
          ["Sophie Côté", "", "Samsung S20", "cellulaire", "aucun", "Écran fissuré", "", "", "en_attente", "", 0.2]
        ];
        const XLSX = await import('xlsx');
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(ws_data);
        XLSX.utils.book_append_sheet(wb, ws, 'Diagnostics');
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'binary' });

        const s2ab = (s: string) => {
          const buf = new ArrayBuffer(s.length);
          const view = new Uint8Array(buf);
          for (let i = 0; i < s.length; i++) view[i] = s.charCodeAt(i) & 0xff;
          return buf;
        };

        const blob = new Blob([s2ab(wbout)], { type: 'application/octet-stream' });
        await saveFile('exemple_import_evenement.xlsx', blob);
        return;
      } catch (err) {
        console.error(err);
        showToast("Erreur lors de la génération de l'exemple Excel.", 'error');
        return;
      }
    }

    const blob = new Blob([content], { type: mimeType });
    await saveFile(fileName, blob);
  };

  const activeMatrix = MATRICES_LIST.find((m) => m.type === selectedType);
  const terrainMatrices = MATRICES_LIST.filter((m) => m.family === 'terrain');
  const formationMatrices = MATRICES_LIST.filter((m) => m.family === 'formation');

  const renderMatrixCard = (matrix: MatrixDetails) => {
    const Icon = matrix.icon;
    const isSelected = selectedType === matrix.type;
    return (
      <button
        key={matrix.type}
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={() => {
          setSelectedType(matrix.type);
          setErrors((prev) => ({ ...prev, type: '' }));
          if (!name) {
            setName(`${matrix.title} - ${new Date().toLocaleDateString('fr-CA', { month: 'short', year: 'numeric' })}`);
          }
        }}
        className={`flex items-start gap-3.5 p-4 rounded-2xl text-left transition-colors duration-150 cursor-pointer h-full ${
          isSelected
            ? 'surface-card border-2 border-primary bg-app-primary-soft/60'
            : 'surface-card border border-app-card-border hover:border-app-primary-soft-border'
        }`}
      >
        <div
          className={`p-2.5 rounded-xl shrink-0 transition-colors duration-150 ${
            isSelected
              ? 'bg-primary text-secondary'
              : 'bg-app-surface-subtle text-app-primary-ink border border-app-card-border'
          }`}
          aria-hidden="true"
        >
          <Icon size={20} />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h4 className="font-bold text-app-text font-display text-base leading-tight">{matrix.title}</h4>
          <p className="text-xs text-app-text-muted leading-snug line-clamp-2 font-sans">{matrix.description}</p>
        </div>
      </button>
    );
  };

  return (
    <section aria-labelledby="new-event-heading" className="space-y-6">
      <div className="space-y-1">
        <h2 id="new-event-heading" className="text-2xl font-display font-bold text-app-text">
          Nouvelle activité Insertech
        </h2>
        <p className="text-sm text-app-text-muted font-sans">
          Choisissez le format d'événement ci-dessous, puis renseignez les informations essentielles pour démarrer.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Étape 1 : Choix de la matrice regroupé par famille (Loi de Miller / Gestalt) */}
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-base sm:text-lg font-display font-bold text-app-text flex items-center gap-2">
              <span>1. Choisir le type d'activité</span>
              {selectedType && activeMatrix && <Badge tone={activeMatrix.badgeTone}>{activeMatrix.title}</Badge>}
            </h3>
            {errors.type && (
              <span role="alert" className="text-danger text-xs font-semibold">
                {errors.type}
              </span>
            )}
          </div>

          <div role="radiogroup" aria-label="Choisir le type de matrice d'activité" className="space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-app-text-muted">Activités terrain & réparation</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {terrainMatrices.map(renderMatrixCard)}
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-app-text-muted">Formations, ateliers & conférences</p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {formationMatrices.map(renderMatrixCard)}
              </div>
            </div>
          </div>
        </div>

        {/* Étape 2 : Détails essentiels + divulgation progressive des options avancées */}
        <Card padding="lg" variant={selectedType ? 'default' : 'subtle'} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-card-border pb-3.5">
            <div>
              <h3 className="text-base sm:text-lg font-display font-bold text-app-text">
                2. Détails de l'événement
              </h3>
              <p className="text-xs text-app-text-muted">
                Nom, date et municipalité suffisent pour ouvrir la console.
              </p>
            </div>

            <label
              htmlFor="eventImportSelector"
              className="min-h-9 px-3 py-1.5 rounded-xl bg-app-surface-subtle border border-app-card-border text-app-text hover:border-app-primary-soft-border text-xs font-semibold cursor-pointer inline-flex items-center gap-2 transition-colors duration-150 focus-within:ring-2 focus-within:ring-secondary"
            >
              <Upload size={14} className="text-app-primary-ink" aria-hidden="true" />
              <span>Importer un fichier</span>
              <input
                id="eventImportSelector"
                type="file"
                accept={fileAccept('.json,.csv,.md,.tex,.latex,.xlsx,.xls')}
                onChange={onImportEvent}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1 md:col-span-2">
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
                Date de l'activité <span className="text-app-primary-ink">*</span>
              </label>
              <input
                id="eventDate"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={fieldInputClass}
              />
            </div>

            <div className="space-y-1 md:col-span-3">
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

          {/* Divulgation progressive : options avancées repliées par défaut */}
          <details className="group rounded-xl border border-app-card-border bg-app-surface-subtle/60 p-3.5">
            <summary className="flex items-center justify-between gap-2 text-xs font-semibold text-app-text cursor-pointer select-none list-none">
              <span>Options avancées (lieu précis, partenaire, logos & gabarits d'import)</span>
              <ChevronDown size={16} className="text-app-text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
            </summary>

            <div className="pt-4 mt-3 border-t border-app-card-border grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  Partenaire coorganisateur / Client
                </label>
                <div className="relative">
                  <Building className="absolute left-3 top-1/2 -translate-y-1/2 text-app-text-muted pointer-events-none" size={15} aria-hidden="true" />
                  <input
                    id="eventPartner"
                    type="text"
                    value={partner}
                    onChange={(e) => setPartner(e.target.value)}
                    placeholder="Ex. Cégep du Vieux Montréal, Ville de Longueuil"
                    className={`${fieldInputClass} pl-9`}
                  />
                </div>
              </div>

              <div className="space-y-3 md:col-span-2">
                <span className={fieldLabelClass}>Logos des partenaires coorganisateurs</span>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  <label
                    htmlFor="partnerLogosSelector"
                    className="min-h-10 px-3.5 py-2 rounded-xl bg-app-card border border-app-card-border text-app-text hover:border-app-primary-soft-border text-xs font-semibold cursor-pointer transition-colors duration-150 inline-flex items-center gap-2 shrink-0 focus-within:ring-2 focus-within:ring-secondary"
                  >
                    <Plus size={14} className="text-app-primary-ink" aria-hidden="true" />
                    <span>Ajouter des logos</span>
                    <input
                      id="partnerLogosSelector"
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleAddLogo}
                      className="sr-only"
                    />
                  </label>

                  {errors.logo && <span className="text-danger text-xs font-semibold block">{errors.logo}</span>}

                  {partnerLogos.length > 0 && (
                    <div className="flex-grow grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                      {partnerLogos.map((logo) => (
                        <div key={logo.id} className="relative group/logo rounded-xl overflow-hidden border border-app-card-border bg-white aspect-video flex items-center justify-center p-1.5">
                          <img src={logo.data} alt={logo.name} className="max-h-full max-w-full object-contain" />
                          <button
                            type="button"
                            aria-label={`Supprimer le logo ${logo.name}`}
                            onClick={() => handleRemoveLogo(logo.id)}
                            className="absolute inset-0 bg-danger/85 text-white opacity-0 group-hover/logo:opacity-100 group-focus-within/logo:opacity-100 focus:opacity-100 flex items-center justify-center transition-opacity duration-150 cursor-pointer"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 md:col-span-2 pt-2 border-t border-app-card-border">
                <span className={fieldLabelClass}>Télécharger un gabarit d'import</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['json', 'csv', 'md', 'tex', 'xlsx'] as const).map((fmt) => (
                    <Button
                      key={fmt}
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => downloadImportExample(fmt)}
                    >
                      {fmt.toUpperCase()}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </details>

          {/* Action primaire unique */}
          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary" size="lg">
              <span>Créer l'activité</span>
              <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </div>
        </Card>
      </form>
    </section>
  );
}
