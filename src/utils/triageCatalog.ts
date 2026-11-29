import type { DeviceCategory, TriageDetails, TriagePowerState } from '../types';

export type TriageIconKey =
  | 'zap'
  | 'battery'
  | 'monitor'
  | 'keyboard'
  | 'wrench'
  | 'fan'
  | 'cpu'
  | 'gauge'
  | 'refresh'
  | 'terminal'
  | 'wifi'
  | 'user'
  | 'smartphone'
  | 'volume'
  | 'settings';

export interface TriageSymptomCard {
  id: string;
  label: string;
  subtitle: string;
  domain: 'materiel' | 'logiciel';
  categories: DeviceCategory[];
  iconKey: TriageIconKey;
  precisions: string[];
}

export const TRIAGE_POWER_STATE_LABELS: Record<TriagePowerState, string> = {
  allume: "S'allume",
  ne_sallume_pas: "Ne s'allume pas",
  intermittent: 'Parfois'
};

export const TRIAGE_SYMPTOM_CARDS: TriageSymptomCard[] = [
  // =========================================================================
  // PORTABLE (laptop) — Matériel
  // =========================================================================
  {
    id: 'Ne démarre pas / Alimentation',
    label: 'Ne démarre pas / Alimentation',
    subtitle: "Aucun voyant, s'éteint, chargeur",
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'zap',
    precisions: [
      'Aucune réaction (aucun voyant)',
      'Voyant allumé mais ne démarre pas',
      'Chargeur ou câble abîmé',
      'Port de charge lâche'
    ]
  },
  {
    id: 'Batterie / Charge',
    label: 'Batterie / Charge',
    subtitle: 'Ne charge plus, autonomie faible, gonflée',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'battery',
    precisions: [
      'Se décharge très vite',
      'Ne charge plus (reste branché)',
      'Batterie ou boîtier gonflé'
    ]
  },
  {
    id: 'Écran / Affichage',
    label: 'Écran / Affichage',
    subtitle: 'Écran noir, fissuré, lignes, scintillement',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'monitor',
    precisions: [
      'Écran totalement noir',
      'Vitre ou dalle fissurée',
      'Lignes, taches ou scintillement',
      'Luminosité très faible'
    ]
  },
  {
    id: 'Clavier / Pavé tactile',
    label: 'Clavier / Pavé tactile',
    subtitle: 'Touches bloquées, liquide, pavé fou',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'keyboard',
    precisions: [
      'Certaines touches ne répondent plus',
      'Clavier entier inactif',
      'Pavé tactile bloqué ou fou',
      'Liquide renversé sur le clavier'
    ]
  },
  {
    id: 'Charnière / Boîtier',
    label: 'Charnière / Boîtier',
    subtitle: 'Charnière cassée, coque ouverte',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'wrench',
    precisions: [
      'Charnière cassée ou bloquée',
      'Boîtier décollé / vis arrachées',
      "Ne ferme ou n'ouvre plus bien"
    ]
  },
  {
    id: 'Surchauffe / Ventilateur',
    label: 'Surchauffe / Ventilateur',
    subtitle: 'Bruyant, brûlant, poussière',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'fan',
    precisions: [
      'Ventilateur très bruyant',
      'Devient brûlant',
      "S'éteint tout seul quand il chauffe",
      'Poussière / nettoyage préventif'
    ]
  },
  {
    id: 'Ports / Audio / Disque-RAM',
    label: 'Ports / Audio / Disque-RAM',
    subtitle: 'USB, son, caméra, ajout SSD/RAM',
    domain: 'materiel',
    categories: ['laptop'],
    iconKey: 'cpu',
    precisions: [
      'Port USB / HDMI ne répond plus',
      'Pas de son / micro / caméra',
      'Ajouter RAM ou SSD',
      'Disque bruyant ou non détecté'
    ]
  },

  // =========================================================================
  // PC TOUR (pc_tour) — Matériel (aucune batterie ni charnière/pavé)
  // =========================================================================
  {
    id: 'Ne démarre pas / Alimentation',
    label: 'Ne démarre pas / Alimentation',
    subtitle: "Aucun signe, ventilateurs sans image, bips",
    domain: 'materiel',
    categories: ['pc_tour'],
    iconKey: 'zap',
    precisions: [
      'Aucune réaction au bouton',
      "Ventilateurs tournent mais rien à l'écran",
      "S'éteint aussitôt / bips"
    ]
  },
  {
    id: 'Affichage / Carte vidéo',
    label: 'Affichage / Carte vidéo',
    subtitle: 'Aucun signal moniteur, lignes, artefacts',
    domain: 'materiel',
    categories: ['pc_tour'],
    iconKey: 'monitor',
    precisions: [
      'Aucun signal sur le moniteur',
      'Lignes, pixels ou artefacts',
      'Résolution bloquée'
    ]
  },
  {
    id: 'Surchauffe / Ventilateur',
    label: 'Surchauffe / Ventilateur',
    subtitle: 'Ventilation bruyante, chauffe, dépoussiérage',
    domain: 'materiel',
    categories: ['pc_tour'],
    iconKey: 'fan',
    precisions: [
      'Ventilateur très bruyant',
      "S'éteint quand il chauffe",
      'Dépoussiérage / pâte thermique'
    ]
  },
  {
    id: 'Disque / RAM / Composantes',
    label: 'Disque / RAM / Composantes',
    subtitle: 'Ajout SSD/RAM, disque bruyant, carte mère',
    domain: 'materiel',
    categories: ['pc_tour'],
    iconKey: 'cpu',
    precisions: [
      'Disque dur bruyant ou HS',
      'Ajouter SSD ou RAM',
      'Erreur mémoire / carte mère'
    ]
  },
  {
    id: 'Ports / USB / Audio / Périphérique',
    label: 'Ports / USB / Audio / Périphérique',
    subtitle: 'USB, prise son, clavier, souris, imprimante',
    domain: 'materiel',
    categories: ['pc_tour'],
    iconKey: 'wrench',
    precisions: [
      'Ports USB ne fonctionnent plus',
      'Pas de son ou micro',
      'Clavier / souris / imprimante non détecté'
    ]
  },

  // =========================================================================
  // PORTABLE & PC TOUR — Logiciel
  // =========================================================================
  {
    id: 'Lenteur / Nettoyage / Virus',
    label: 'Lenteur / Nettoyage / Virus',
    subtitle: 'Ralentissements, disque plein, publicités',
    domain: 'logiciel',
    categories: ['laptop', 'pc_tour'],
    iconKey: 'gauge',
    precisions: [
      'Très lent au démarrage',
      'Lent sur internet / fenêtres publicitaires',
      'Disque presque plein',
      'Mises à jour bloquées'
    ]
  },
  {
    id: 'Démarrage système / Écran bleu',
    label: 'Démarrage système / Écran bleu',
    subtitle: 'Boucle démarrage, bloqué sur logo, erreur OS',
    domain: 'logiciel',
    categories: ['laptop', 'pc_tour'],
    iconKey: 'refresh',
    precisions: [
      'Écran bleu ou redémarrage en boucle',
      'Bloqué sur le logo Windows / Apple',
      'Disque non trouvé au démarrage'
    ]
  },
  {
    id: "Installer Linux / Réinstaller l'OS",
    label: "Installer Linux / Réinstaller l'OS",
    subtitle: 'Passer à Linux, double boot, réinstallation',
    domain: 'logiciel',
    categories: ['laptop', 'pc_tour'],
    iconKey: 'terminal',
    precisions: [
      'Passer à Linux (remplacer Windows)',
      'Linux en double démarrage',
      'Réinstaller Windows ou macOS'
    ]
  },
  {
    id: 'Wi-Fi / Bluetooth / Imprimante',
    label: 'Wi-Fi / Bluetooth / Imprimante',
    subtitle: 'Réseau absent, coupures, périphérique sans-fil',
    domain: 'logiciel',
    categories: ['laptop', 'pc_tour'],
    iconKey: 'wifi',
    precisions: [
      'Aucun réseau Wi-Fi détecté',
      'Wi-Fi se déconnecte souvent',
      'Bluetooth ne jumelle pas',
      'Imprimante ne répond pas'
    ]
  },
  {
    id: 'Compte / Courriel / Données',
    label: 'Compte / Courriel / Données',
    subtitle: 'Mot de passe, courriel, sauvegarde/transfert',
    domain: 'logiciel',
    categories: ['laptop', 'pc_tour'],
    iconKey: 'user',
    precisions: [
      'Mot de passe ou session oublié',
      'Problème de courriel',
      'Sauvegarder ou transférer des fichiers'
    ]
  },

  // =========================================================================
  // CELLULAIRE & TABLETTE — Matériel
  // =========================================================================
  {
    id: 'Écran / Tactile',
    label: 'Écran / Tactile',
    subtitle: 'Vitre fissurée, écran noir, tactile bloqué',
    domain: 'materiel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'smartphone',
    precisions: [
      'Vitre fissurée mais affichage OK',
      'Écran totalement noir',
      'Tactile ne répond plus ou appuie seul',
      "Lignes ou taches sur l'écran"
    ]
  },
  {
    id: 'Charge / Batterie / Port',
    label: 'Charge / Batterie / Port',
    subtitle: 'Ne charge plus, câble lâche, batterie gonflée',
    domain: 'materiel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'battery',
    precisions: [
      'Ne charge plus du tout',
      'Le câble ne tient pas / faux contact',
      'Batterie se vide très vite',
      'Boîtier ou écran soulevé (batterie gonflée)'
    ]
  },
  {
    id: 'Son / Micro / Caméra / Boutons',
    label: 'Son / Micro / Caméra / Boutons',
    subtitle: 'Audio faible, micro muet, caméra, boutons',
    domain: 'materiel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'volume',
    precisions: [
      "On ne m'entend pas (micro)",
      'Son faible ou absent',
      'Caméra floue ou noire',
      'Bouton volume / power bloqué'
    ]
  },

  // =========================================================================
  // CELLULAIRE & TABLETTE — Logiciel
  // =========================================================================
  {
    id: 'Lent / Stockage plein / Mises à jour',
    label: 'Lent / Stockage plein / Mises à jour',
    subtitle: 'Mémoire saturée, applis qui plantent',
    domain: 'logiciel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'gauge',
    precisions: [
      'Stockage saturé (photos / applis)',
      'Applications qui plantent',
      'Mise à jour bloquée',
      'Très lent au quotidien'
    ]
  },
  {
    id: 'Compte / Mot de passe / Données',
    label: 'Compte / Mot de passe / Données',
    subtitle: 'Apple ID / Google, courriel, transfert photos',
    domain: 'logiciel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'user',
    precisions: [
      'Apple ID / compte Google bloqué',
      'Courriel ne synchronise plus',
      'Transférer photos / contacts',
      'Mot de passe oublié'
    ]
  },
  {
    id: 'Wi-Fi / Réseau cellulaire / Bluetooth',
    label: 'Wi-Fi / Réseau cellulaire / Bluetooth',
    subtitle: 'Pas de Wi-Fi, carte SIM, Bluetooth',
    domain: 'logiciel',
    categories: ['cellulaire', 'tablette'],
    iconKey: 'wifi',
    precisions: [
      'Wi-Fi ne connecte pas',
      'Pas de réseau cellulaire / carte SIM',
      'Bluetooth ne détecte pas'
    ]
  },

  // =========================================================================
  // AUTRE (imprimante, console, périphérique...) — Matériel & Logiciel
  // =========================================================================
  {
    id: "Alimentation / Ne s'allume pas",
    label: "Alimentation / Ne s'allume pas",
    subtitle: "Aucun courant, câble, s'éteint seul",
    domain: 'materiel',
    categories: ['autre'],
    iconKey: 'zap',
    precisions: ['Aucune réaction', 'Câble / bloc abîmé', "S'éteint tout seul"]
  },
  {
    id: 'Mécanique / Bruit / Pièce brisée',
    label: 'Mécanique / Bruit / Pièce brisée',
    subtitle: 'Pièce coincée, bourrage, bruit anormal',
    domain: 'materiel',
    categories: ['autre'],
    iconKey: 'wrench',
    precisions: ['Pièce coincée ou brisée', 'Bruit anormal', 'Bourrage papier / mécanisme']
  },
  {
    id: 'Connexion / Port / Câble',
    label: 'Connexion / Port / Câble',
    subtitle: 'Prise USB/HDMI, non détecté',
    domain: 'materiel',
    categories: ['autre'],
    iconKey: 'cpu',
    precisions: ['Port USB / HDMI lâche', "Non détecté par l'ordinateur"]
  },
  {
    id: 'Nettoyage / Entretien',
    label: 'Nettoyage / Entretien',
    subtitle: 'Poussière, encrassement, entretien',
    domain: 'materiel',
    categories: ['autre'],
    iconKey: 'fan',
    precisions: ['Poussière / encrassement', 'Entretien préventif']
  },
  {
    id: 'Configuration / Réseau / Pilote',
    label: 'Configuration / Réseau / Pilote',
    subtitle: 'Installation pilote, connexion réseau',
    domain: 'logiciel',
    categories: ['autre'],
    iconKey: 'settings',
    precisions: ['Pilote ou installation', 'Connexion Wi-Fi / réseau']
  },
  {
    id: 'Mise à jour / Réinitialisation',
    label: 'Mise à jour / Réinitialisation',
    subtitle: 'Blocage mise à jour, remise à zéro',
    domain: 'logiciel',
    categories: ['autre'],
    iconKey: 'refresh',
    precisions: ['Mise à jour bloquée', 'Remise à zéro souhaitée']
  }
];

export function getSymptomCardsForCategory(
  category: DeviceCategory,
  domain: 'materiel' | 'logiciel'
): TriageSymptomCard[] {
  return TRIAGE_SYMPTOM_CARDS.filter(
    (card) => card.domain === domain && card.categories.includes(category)
  );
}

export function getPrecisionOptionsForSymptoms(
  category: DeviceCategory,
  symptomIds: string[]
): Array<{ symptomId: string; options: string[] }> {
  const result: Array<{ symptomId: string; options: string[] }> = [];
  for (const symptomId of symptomIds) {
    const card =
      TRIAGE_SYMPTOM_CARDS.find(
        (c) => c.id === symptomId && c.categories.includes(category)
      ) || TRIAGE_SYMPTOM_CARDS.find((c) => c.id === symptomId);
    if (card && card.precisions.length > 0) {
      result.push({ symptomId, options: card.precisions });
    }
  }
  return result;
}

export function formatInitialDiagnosisFromTriage(
  triage: TriageDetails,
  customNote?: string
): string {
  const parts: string[] = [];
  if (triage.symptomIds.length > 0) {
    parts.push(triage.symptomIds.join(' • '));
  }
  if (triage.symptomDetails.length > 0) {
    parts.push(`Précisions : ${triage.symptomDetails.join(', ')}`);
  }
  if (triage.powerState) {
    parts.push(TRIAGE_POWER_STATE_LABELS[triage.powerState]);
  }
  if (triage.liquidOrDrop) {
    parts.push('Chute / liquide signalé');
  }
  if (triage.hasCharger) {
    parts.push('Chargeur présent');
  }
  if (triage.hasBackup) {
    parts.push('Sauvegarde faite');
  }
  if (customNote && customNote.trim()) {
    parts.push(customNote.trim());
  }
  return parts.length > 0 ? parts.join(' • ') : 'Diagnostic général demandé';
}
