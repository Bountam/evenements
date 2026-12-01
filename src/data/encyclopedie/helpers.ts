import type {
  DeviceCategory,
  GuideCommand,
  GuideDiagramId,
  GuideStopCriteria,
  OfflineRepairGuide,
  OperatingSystem,
  RepairSymptomDomain
} from '../../types';

export type Ligne = string;

export interface EtapeSource {
  titre: string;
  lignes: Ligne[];
  detail?: string;
  commandes?: GuideCommand[];
  diagramme?: GuideDiagramId;
}

export interface FicheSource {
  id: string;
  titre: string;
  appareil: string;
  categories: DeviceCategory[];
  os?: OperatingSystem[];
  domaines: RepairSymptomDomain[];
  difficulte: 'Très facile' | 'Facile' | 'Moyen' | 'Difficile';
  duree: string;
  intro: string;
  outils: string[];
  pieces: string[];
  recherche: string;
  motsCles?: string[];
  actionsSuggerees?: string[];
  pieceSuggerree?: string;
  criteresArret: GuideStopCriteria;
  etapes: EtapeSource[];
}

export const GUIDES_LOCAUX_VERSION = 2;
const DATE_REDACTION = 1796083200000;

export const SECURITE_PORTABLE =
  '!Éteindre complètement (pas en veille), débrancher le chargeur et débrancher la nappe de batterie avant de toucher la carte mère.';
export const SECURITE_TOUR =
  '!Débrancher le cordon secteur, basculer l’interrupteur du bloc sur 0 et maintenir le bouton Power 5 s avant d’ouvrir.';
export const SECURITE_ESD =
  'r:Se décharger en touchant une pièce métallique reliée à la terre ou porter un bracelet antistatique.';
export const VIS =
  'r:Classer les vis par étape sur un tapis magnétique ou une feuille annotée : leurs longueurs diffèrent souvent.';
export const DONNEES =
  '!Demander au participant si ses données sont sauvegardées avant toute intervention sur le disque ou le système.';

function ligne(texte: Ligne) {
  if (texte.startsWith('!')) return { text: texte.slice(1).trim(), bullet: 'icon_caution', level: 0 };
  if (texte.startsWith('i:')) return { text: texte.slice(2).trim(), bullet: 'icon_note', level: 0 };
  if (texte.startsWith('r:')) return { text: texte.slice(2).trim(), bullet: 'icon_reminder', level: 0 };
  return { text: texte.trim(), bullet: 'black', level: 0 };
}

export function cmd(
  id: string,
  os: GuideCommand['os'],
  label: string,
  command: string,
  explanation: string,
  risk: GuideCommand['risk'] = 'lecture'
): GuideCommand {
  return { id, os, label, command, explanation, risk };
}

export function creerFiche(src: FicheSource, rang: number): OfflineRepairGuide {
  return {
    id: `local-${src.id}`,
    source: 'builtin',
    lang: 'fr',
    title: src.titre,
    device: src.appareil,
    brands: [],
    models: [],
    categories: src.categories,
    operatingSystems: src.os,
    symptomDomains: src.domaines,
    difficulty: src.difficulte,
    timeRequired: src.duree,
    introduction: src.intro,
    tools: src.outils,
    parts: src.pieces,
    ifixitRecherche: src.recherche,
    ifixitLinks: [],
    reluPar: '',
    version: GUIDES_LOCAUX_VERSION,
    updatedAt: DATE_REDACTION + rang,
    keywords: src.motsCles,
    suggestedActions: src.actionsSuggerees,
    suggestedPart: src.pieceSuggerree,
    stopCriteria: src.criteresArret,
    steps: src.etapes.map((etape, i) => ({
      stepid: i + 1,
      orderby: i + 1,
      title: etape.titre,
      images: [],
      lines: etape.lignes.map(ligne),
      detail: etape.detail,
      commands: etape.commandes,
      diagramId: etape.diagramme
    }))
  };
}
