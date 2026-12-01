import type { OfflineRepairGuide } from '../types';
import { creerFiche, GUIDES_LOCAUX_VERSION, type FicheSource } from './encyclopedie/helpers';
import { FICHES_PORTABLES } from './encyclopedie/portables';
import { FICHES_PC_TOUR } from './encyclopedie/pcTour';
import { FICHES_WINDOWS } from './encyclopedie/windows';
import { FICHES_LINUX } from './encyclopedie/linux';
import { FICHES_MACOS } from './encyclopedie/macos';
import { FICHES_DONNEES_RESEAU } from './encyclopedie/donneesReseau';
import { FICHES_MOBILES } from './encyclopedie/mobiles';

export { GUIDES_LOCAUX_VERSION };

const TOUTES_SOURCES: FicheSource[] = [
  ...FICHES_PORTABLES,
  ...FICHES_PC_TOUR,
  ...FICHES_WINDOWS,
  ...FICHES_LINUX,
  ...FICHES_MACOS,
  ...FICHES_DONNEES_RESEAU,
  ...FICHES_MOBILES
];

/**
 * Encyclopédie hors-ligne unifiée Insertech (matériel + logiciel, zéro doublon, zéro URL distante).
 */
export const GUIDES_LOCAUX: OfflineRepairGuide[] = TOUTES_SOURCES.map(creerFiche);

// Conservé vide pour compatibilité avec les tests qui vérifiaient l'ancien jeu de fiches courtes
export const RECHERCHE_FICHES_INITIALES: Record<string, string> = {};
