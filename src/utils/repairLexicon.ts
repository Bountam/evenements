import type { DeviceCategory, FollowUpType, OperatingSystem, RepairTicket, TicketStatus, TriageDetails } from '../types';

export interface LexiconEntry {
  problemId: string;
  domain: 'materiel' | 'logiciel';
  plainExplanation: string;
  safetyWarning: string;
  diagnosticSteps: string[];
  repairSteps: string[];
  recommendedActions: string[];
  whenToReferShopOrPart: string;
}

export const REPLACEMENT_PARTS_OPTIONS = [
  'Batterie de remplacement',
  "Bloc d'alimentation / Chargeur",
  'Disque SSD / NVMe',
  'Barrette mémoire RAM',
  "Dalle d'écran / Câble vidéo",
  'Clavier / Pavé tactile',
  'Pâte thermique / Ventilateur',
  'Autre pièce spécifique'
] as const;

export const REPAIR_ACTIONS_CATALOG = [
  'Nettoyage poussière interne',
  'Remplacement pâte thermique',
  'Ajout / remplacement SSD ou RAM',
  'Réinitialisation batterie / CMOS',
  'Installation Linux',
  'Nettoyage logiciels / mises à jour',
  'Sauvegarde / transfert de données',
  'Test chargeur / connectique',
  'Diagnostic partagé avec le visiteur'
] as const;

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  en_attente: 'En attente',
  assigne: 'Assigné',
  en_cours: 'En cours',
  repare: 'Réparé',
  semi_repare: 'Réparable',
  non_reparable: 'Irréparable',
  abandonne: 'Abandonné'
};

export const FOLLOW_UP_LABELS: Record<FollowUpType, string> = {
  aucune: 'Aucune suite requise',
  piece_rechange: 'Pièce de rechange à commander',
  boutique_insertech: 'Passage en boutique / atelier Insertech',
  recyclage: 'Recyclage — repartir avec l’appareil (recyclermeselectroniques.ca)'
};

// Lorsqu'un participant a un 2e appareil en attente, il retourne en fin de file après sa 1re réparation
export async function bumpRemainingParticipantTicketsToEnd(
  tickets: RepairTicket[],
  closedTicket: RepairTicket,
  writer: (table: string, action: 'put' | 'delete', data: any) => Promise<void>,
  now = Date.now()
): Promise<void> {
  const closedBatch = typeof closedTicket.extraData?.batchId === 'string' ? closedTicket.extraData.batchId : '';
  const closedName = closedTicket.visitorName.trim().toLowerCase();
  const pendingOthers = tickets.filter((t) => {
    if (t.id === closedTicket.id || t.status !== 'en_attente') return false;
    const tBatch = typeof t.extraData?.batchId === 'string' ? t.extraData.batchId : '';
    if (closedBatch && tBatch) return tBatch === closedBatch;
    return closedName !== '' && t.visitorName.trim().toLowerCase() === closedName;
  });
  for (let i = 0; i < pendingOthers.length; i++) {
    const other = pendingOthers[i];
    await writer('tickets', 'put', {
      ...other,
      updatedAt: now + i,
      extraData: { ...(other.extraData || {}), queueOrderAt: now + i }
    });
  }
}

export const REPAIR_LEXICON: Record<string, LexiconEntry> = {
  'Alimentation / Batterie': {
    problemId: 'Alimentation / Batterie',
    domain: 'materiel',
    plainExplanation: "Le courant n'arrive pas correctement à la carte mère ou la batterie ne retient plus sa charge.",
    safetyWarning: 'Toujours débrancher le chargeur et la batterie interne avant de toucher la carte mère.',
    diagnosticSteps: [
      'Tester la prise murale et le bloc chargeur au multimètre',
      'Retirer le chargeur + batterie, maintenir Power 15 s puis rebrancher',
      'Inspecter le port de charge (jeu mécanique ou broche pliée)'
    ],
    repairSteps: [
      'Désoxyder ou resserrer la nappe batterie',
      'Vérifier la tension de la pile CMOS si aucun voyant ne réagit',
      'Tester le démarrage sans batterie (secteur seul si possible)'
    ],
    recommendedActions: ['Test chargeur / connectique', 'Réinitialisation batterie / CMOS'],
    whenToReferShopOrPart: 'Batterie gonflée (< 40 % santé) ou connecteur soudé cassé : commander la pièce ou orienter vers l’atelier Insertech.'
  },
  'Écran / Clavier / Boîtier': {
    problemId: 'Écran / Clavier / Boîtier',
    domain: 'materiel',
    plainExplanation: "Une pièce mécanique ou un câble reliant l'écran ou le clavier a cédé à l'usage.",
    safetyWarning: 'Couper la batterie avant de débrancher une nappe vidéo (eDP/LVDS) pour éviter de griller le rétroéclairage.',
    diagnosticSteps: [
      'Brancher un écran ou clavier USB externe pour isoler la panne',
      'Vérifier sous une lampe si l’image s’affiche faiblement sans rétroéclairage',
      'Contrôler la tension des vis de charnière'
    ],
    repairSteps: [
      'Réinsérer délicatement la nappe clavier ou vidéo',
      'Consolidation mécanique des charnières desserrées',
      'Nettoyage des touches collées ou retrait de débris'
    ],
    recommendedActions: ['Diagnostic partagé avec le visiteur'],
    whenToReferShopOrPart: 'Dalle LCD fissurée ou nappe déchirée : proposer la pièce de rechange exacte ou un appareil reconditionné en boutique.'
  },
  'Surchauffe / Nettoyage': {
    problemId: 'Surchauffe / Nettoyage',
    domain: 'materiel',
    plainExplanation: 'La poussière accumulée empêche la chaleur de sortir et ralentit le processeur par sécurité.',
    safetyWarning: 'Bloquer les pales du ventilateur avec le doigt avant de souffler pour éviter une surtension sur la carte.',
    diagnosticSteps: [
      'Écouter le ventilateur et vérifier les grilles de sortie d’air',
      'Observer les températures CPU en charge légère',
      'Contrôler si la pâte thermique est sèche ou craquelée'
    ],
    repairSteps: [
      'Dépoussiérer radiateur et ventilateur avec pinceau et air sec',
      'Nettoyer l’ancienne pâte à l’alcool isopropylique (> 90 %)',
      'Appliquer un petit pois de pâte thermique neuve et revisser en croix'
    ],
    recommendedActions: ['Nettoyage poussière interne', 'Remplacement pâte thermique'],
    whenToReferShopOrPart: 'Ventilateur grippé ou roulement bruyant : recommander le remplacement du ventilateur.'
  },
  'Composantes / Ports': {
    problemId: 'Composantes / Ports',
    domain: 'materiel',
    plainExplanation: 'Un composant amovible (disque, mémoire vive) ou un port externe limite ou bloque l’appareil.',
    safetyWarning: 'Toucher une partie métallique du châssis (ESD) avant de manipuler la RAM ou le SSD.',
    diagnosticSteps: [
      'Tester le port avec un périphérique sain',
      'Réinsérer les barrettes RAM ou tester une par une',
      'Lire l’état SMART du disque dur / SSD'
    ],
    repairSteps: [
      'Nettoyer contacts dorés (RAM) et ports USB (sans objet métallique sous tension)',
      'Installer ou fixer le nouveau SSD / RAM avec le visiteur',
      'Vérifier la détection dans le BIOS / UEFI'
    ],
    recommendedActions: ['Ajout / remplacement SSD ou RAM', 'Test chargeur / connectique'],
    whenToReferShopOrPart: 'Disque HDD mécanique vieillissant ou 4 Go de RAM insuffisants : proposer un SSD ou barrette RAM.'
  },
  'Lent / Virus / Nettoyage': {
    problemId: 'Lent / Virus / Nettoyage',
    domain: 'logiciel',
    plainExplanation: "Trop de programmes au démarrage, un disque saturé ou des logiciels indésirables freinent l'appareil.",
    safetyWarning: 'Ne jamais supprimer de fichiers personnels sans confirmation écrite ou sauvegarde préalable du visiteur.',
    diagnosticSteps: [
      'Vérifier l’espace libre sur le disque principal (> 15 % idéal)',
      'Inspecter le Gestionnaire des tâches (CPU / Disque à 100 %)',
      'Repérer antivirus redondants et logiciels publicitaires'
    ],
    repairSteps: [
      'Désactiver les applications inutiles au démarrage',
      'Désinstaller les logiciels indésirables avec le visiteur',
      'Lancer une analyse antivirus intégrée (Windows Defender / ClamAV)'
    ],
    recommendedActions: ['Nettoyage logiciels / mises à jour', 'Diagnostic partagé avec le visiteur'],
    whenToReferShopOrPart: 'Si le PC reste lent sur disque dur mécanique : suggérer un passage à Linux ou l’ajout d’un SSD.'
  },
  'Installer Linux': {
    problemId: 'Installer Linux',
    domain: 'logiciel',
    plainExplanation: 'Linux offre un système rapide, sécurisé et libre qui redonne vie aux ordinateurs anciens.',
    safetyWarning: "OBLIGATOIRE : vérifier avec le visiteur que ses photos et documents sont sauvegardés avant d'effacer le disque.",
    diagnosticSteps: [
      'Identifier les logiciels indispensables (bureautique, navigateur, imprimante)',
      'Tester en session Live USB (Wi-Fi, son, pavé tactile)',
      'Choisir la distribution adaptée (Linux Mint, Ubuntu, Zorin OS)'
    ],
    repairSteps: [
      'Sauvegarder les dossiers importants sur clé/disque du visiteur',
      'Lancer l’installateur et vérifier le partitionnement',
      'Montrer au visiteur le navigateur, LibreOffice et les mises à jour'
    ],
    recommendedActions: ['Sauvegarde / transfert de données', 'Installation Linux'],
    whenToReferShopOrPart: 'Invitation à revenir à l’Install Fest ou en boutique Insertech si un besoin spécifique survient.'
  },
  'Démarrage / Réinstallation': {
    problemId: 'Démarrage / Réinstallation',
    domain: 'logiciel',
    plainExplanation: 'Le système d’exploitation est corrompu ou une mise à jour interrompue empêche le démarrage normal.',
    safetyWarning: 'Vérifier l’état physique du disque avant toute réinstallation pour éviter de perdre des données.',
    diagnosticSteps: [
      'Noter le code d’erreur affiché au démarrage ou écran bleu',
      'Vérifier l’ordre de démarrage et l’état SMART dans le BIOS',
      'Tester le démarrage en mode sans échec ou Live USB'
    ],
    repairSteps: [
      'Récupérer les fichiers critiques avant réparation système',
      'Réparer le chargeur de démarrage / SFC ou réinstaller proprement',
      'Appliquer les pilotes essentiels (Wi-Fi, vidéo)'
    ],
    recommendedActions: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    whenToReferShopOrPart: 'Disque en fin de vie : proposer remplacement par SSD en atelier Insertech.'
  },
  'Internet / Compte / Données': {
    problemId: 'Internet / Compte / Données',
    domain: 'logiciel',
    plainExplanation: 'Le problème vient de la connexion sans fil, d’un pilote réseau ou de la gestion d’un compte.',
    safetyWarning: 'Ne jamais noter ou conserver les mots de passe du visiteur après l’événement.',
    diagnosticSteps: [
      'Vérifier le bouton ou raccourci avion physique du PC',
      'Tester un autre réseau Wi-Fi ou partage de connexion',
      'Vérifier le pilote réseau dans le gestionnaire de périphériques'
    ],
    repairSteps: [
      'Oublier et reconnecter le réseau / réinitialiser la pile réseau',
      'Accompagner le visiteur pour réinitialiser son mot de passe sur son propre appareil',
      'Configurer une sauvegarde claire (clé USB ou dossier local)'
    ],
    recommendedActions: ['Nettoyage logiciels / mises à jour', 'Sauvegarde / transfert de données'],
    whenToReferShopOrPart: 'Carte Wi-Fi interne défaillante : adaptateur USB Wi-Fi disponible en boutique.'
  }
};

export const FALLBACK_LEXICON_ENTRY: LexiconEntry = {
  problemId: 'Diagnostic général',
  domain: 'materiel',
  plainExplanation: 'Vérification méthodique étape par étape avec le participant pour cerner l’origine de la panne.',
  safetyWarning: 'Débrancher l’appareil avant toute ouverture mécanique.',
  diagnosticSteps: [
    'Reproduire le problème devant le visiteur',
    'Isoler si la cause est matérielle (test externe) ou logicielle (session USB)',
    'Expliquer les options possibles avant d’intervenir'
  ],
  repairSteps: [
    'Effectuer les vérifications simples en premier (câbles, chargeur, espace disque)',
    'Impliquer le visiteur à chaque étape',
    'Valider le résultat final avant le départ'
  ],
  recommendedActions: ['Diagnostic partagé avec le visiteur'],
  whenToReferShopOrPart: 'Selon le constat, proposer une pièce de rechange ou un passage en boutique Insertech.'
};

const LEXICON_ALIAS_MAP: Record<string, string> = {
  'Ne démarre pas / Alimentation': 'Alimentation / Batterie',
  'Batterie / Charge': 'Alimentation / Batterie',
  'Charge / Batterie / Port': 'Alimentation / Batterie',
  "Alimentation / Ne s'allume pas": 'Alimentation / Batterie',
  'Écran / Affichage': 'Écran / Clavier / Boîtier',
  'Affichage / Carte vidéo': 'Écran / Clavier / Boîtier',
  'Écran / Tactile': 'Écran / Clavier / Boîtier',
  'Clavier / Pavé tactile': 'Écran / Clavier / Boîtier',
  'Charnière / Boîtier': 'Écran / Clavier / Boîtier',
  'Surchauffe / Ventilateur': 'Surchauffe / Nettoyage',
  'Nettoyage / Entretien': 'Surchauffe / Nettoyage',
  'Ports / Audio / Disque-RAM': 'Composantes / Ports',
  'Disque / RAM / Composantes': 'Composantes / Ports',
  'Ports / USB / Audio / Périphérique': 'Composantes / Ports',
  'Son / Micro / Caméra / Boutons': 'Composantes / Ports',
  'Connexion / Port / Câble': 'Composantes / Ports',
  'Mécanique / Bruit / Pièce brisée': 'Composantes / Ports',
  'Lenteur / Nettoyage / Virus': 'Lent / Virus / Nettoyage',
  'Lent / Stockage plein / Mises à jour': 'Lent / Virus / Nettoyage',
  "Installer Linux / Réinstaller l'OS": 'Installer Linux',
  'Démarrage système / Écran bleu': 'Démarrage / Réinstallation',
  'Mise à jour / Réinitialisation': 'Démarrage / Réinstallation',
  'Wi-Fi / Bluetooth / Imprimante': 'Internet / Compte / Données',
  'Compte / Courriel / Données': 'Internet / Compte / Données',
  'Compte / Mot de passe / Données': 'Internet / Compte / Données',
  'Wi-Fi / Réseau cellulaire / Bluetooth': 'Internet / Compte / Données',
  'Configuration / Réseau / Pilote': 'Internet / Compte / Données'
};

export function getLexiconEntriesForSymptoms(symptoms: string[]): LexiconEntry[] {
  const seen = new Set<string>();
  const entries: LexiconEntry[] = [];
  for (const s of symptoms) {
    const key = REPAIR_LEXICON[s] ? s : LEXICON_ALIAS_MAP[s];
    if (key && REPAIR_LEXICON[key] && !seen.has(key)) {
      seen.add(key);
      entries.push(REPAIR_LEXICON[key]);
    }
  }
  return entries.length > 0 ? entries : [FALLBACK_LEXICON_ENTRY];
}

// ============================================================================
// Moteur de règles de diagnostic local 100 % hors-ligne + requêtes iFixit
// ============================================================================

export interface DiagnosticQuestion {
  id: string;
  label: string;
  tip: string;
}

export interface DiagnosticQuickCheck {
  id: string;
  label: string;
  category: 'materiel' | 'logiciel' | 'securite';
}

export interface DiagnosticChecklistRule {
  id: string;
  title: string;
  categories?: DeviceCategory[];
  operatingSystems?: OperatingSystem[];
  keywords: string[];
  questions: DiagnosticQuestion[];
  quickChecks: DiagnosticQuickCheck[];
  suggestedKeywordsFr: string[];
  suggestedKeywordsEn: string[];
}

export interface DiagnosticSuggestionsResult {
  matchedRuleIds: string[];
  questions: DiagnosticQuestion[];
  quickChecks: DiagnosticQuickCheck[];
  suggestedKeywords: {
    fr: string[];
    en: string[];
  };
}

/** Normalise un texte pour la correspondance sans accents et insensible à la casse. */
export function normalizeDiagnosticText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const DIAGNOSTIC_CHECKLIST_RULES: DiagnosticChecklistRule[] = [
  {
    id: 'power_no_boot',
    title: 'Alimentation & démarrage (Portable)',
    categories: ['laptop'],
    keywords: [
      'demarre',
      'demarrage',
      'allume',
      'no boot',
      'boot',
      'alimentation',
      'secteur',
      'chargeur',
      'ne repond',
      'eteint',
      'bios',
      'uefi',
      'bleu'
    ],
    questions: [
      {
        id: 'q_power_ac_only',
        label: "L'appareil réagit-il sur secteur sans batterie ?",
        tip: 'Permet de distinguer une batterie en court-circuit d’un problème de carte mère ou de chargeur.'
      },
      {
        id: 'q_power_leds',
        label: 'Un voyant de charge, un ventilateur ou un bip s’active-t-il au bouton Power ?',
        tip: 'Une LED clignotante ou une séquence de bips indique souvent un code d’erreur RAM/alimentation.'
      },
      {
        id: 'q_power_incident',
        label: 'Y a-t-il eu une coupure de courant, une chute ou un liquide renversé récemment ?',
        tip: 'En cas de liquide, ne pas rallumer et inspecter d’abord toute trace d’oxydation interne.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_power_outlet_charger',
        label: 'Tester la prise murale et mesurer/tester le chargeur avec un bloc sain',
        category: 'materiel'
      },
      {
        id: 'chk_power_drain_15s',
        label: 'Débrancher secteur + batterie, maintenir Power 15 secondes puis rebrancher le secteur seul',
        category: 'securite'
      },
      {
        id: 'chk_power_ram_cmos',
        label: 'Contrôler la pile CMOS et réinsérer les barrettes RAM (si accessibles)',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['alimentation', 'demarrage'],
    suggestedKeywordsEn: ['power', 'dc jack']
  },
  {
    id: 'battery_charge',
    title: 'Batterie & circuit de charge',
    categories: ['laptop'],
    keywords: [
      'batterie',
      'battery',
      'charge',
      'autonomie',
      'decharge',
      'usb-c',
      'connecteur',
      'port de charge',
      'gonfle'
    ],
    questions: [
      {
        id: 'q_batt_original_charger',
        label: 'Le participant utilise-t-il le chargeur d’origine (puissance en Watts suffisante) ?',
        tip: 'Un chargeur USB-C de téléphone (15-20 W) ne suffit pas pour charger la plupart des portables (45-65 W).'
      },
      {
        id: 'q_batt_swollen',
        label: 'Le boîtier ou le pavé tactile semble-t-il soulevé par une batterie gonflée ?',
        tip: 'Une batterie gonflée présente un risque de sécurité : manipuler sans percer ni plier.'
      },
      {
        id: 'q_batt_loose_port',
        label: 'Faut-il bouger le câble pour que le voyant de charge s’allume ?',
        tip: 'Signale un port de charge encrassé, desserré ou une broche endommagée.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_batt_safety_disconnect',
        label: 'Débrancher le chargeur et inspecter visuellement si la batterie est gonflée',
        category: 'securite'
      },
      {
        id: 'chk_batt_port_clean',
        label: 'Inspecter et nettoyer délicatement le port de charge (sans objet métallique)',
        category: 'materiel'
      },
      {
        id: 'chk_batt_cable_health',
        label: 'Tester avec un autre câble/chargeur et vérifier l’usure batterie dans l’OS ou le BIOS',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['batterie'],
    suggestedKeywordsEn: ['battery']
  },
  {
    id: 'screen_display',
    title: 'Écran, affichage & carte vidéo',
    categories: ['laptop', 'pc_tour'],
    keywords: [
      'ecran',
      'affichage',
      'noir',
      'fissure',
      'casse',
      'retroeclairage',
      'scintille',
      'screen',
      'display',
      'lcd',
      'moniteur'
    ],
    questions: [
      {
        id: 'q_screen_external',
        label: 'Un écran externe (HDMI / USB-C) affiche-t-il une image ?',
        tip: 'Si l’image est nette sur écran externe, le processeur graphique fonctionne et la panne vise la dalle ou sa nappe.'
      },
      {
        id: 'q_screen_flashlight',
        label: 'Voit-on faiblement le bureau en éclairant l’écran avec une lampe de poche ?',
        tip: 'Indique une panne du rétroéclairage ou du fusible backlight (pas nécessairement la dalle entière).'
      },
      {
        id: 'q_screen_hinge_drop',
        label: 'La perte d’affichage varie-t-elle selon l’angle d’ouverture ou suite à une chute ?',
        tip: 'Un changement selon l’angle pointe vers un câble vidéo (eDP/LVDS) pincé dans la charnière.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_screen_battery_off',
        label: 'Toujours couper la batterie avant de manipuler la nappe vidéo (risque de griller le rétroéclairage)',
        category: 'securite'
      },
      {
        id: 'chk_screen_external_test',
        label: 'Brancher un moniteur externe pour isoler carte graphique vs dalle/câble interne',
        category: 'materiel'
      },
      {
        id: 'chk_screen_touch_flex',
        label: 'Vérifier la nappe eDP/LVDS, la visserie des charnières et la réponse tactile',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['ecran'],
    suggestedKeywordsEn: ['screen', 'display']
  },
  {
    id: 'slow_os_disk',
    title: 'Lenteur, système d’exploitation & stockage',
    categories: ['laptop', 'pc_tour'],
    keywords: [
      'lent',
      'lenteur',
      'rame',
      'fige',
      'bloque',
      'virus',
      'malware',
      'disque',
      'ssd',
      'hdd',
      'linux',
      'windows',
      'macos',
      'mac',
      'mise a jour',
      'reinstallation',
      'demarrage'
    ],
    questions: [
      {
        id: 'q_os_backup',
        label: 'Les photos et documents importants du participant sont-ils déjà sauvegardés ?',
        tip: 'Indispensable avant toute réinstallation, installation Linux ou test destructif.'
      },
      {
        id: 'q_os_when_started',
        label: 'La lenteur est-elle apparue progressivement ou juste après une mise à jour ?',
        tip: 'Une chute soudaine après mise à jour oriente vers le pilote, Windows Update ou un disque saturé.'
      },
      {
        id: 'q_os_clicking_noise',
        label: 'L’appareil émet-il de petits cliquetis ou reste-t-il bloqué à 100 % disque ?',
        tip: 'Un cliquetis ou un disque à 100 % constant indique un disque dur mécanique vieillissant à cloner d’urgence.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_os_backup_first',
        label: 'Confirmer avec le participant qu’aucune donnée critique n’est à risque avant modification',
        category: 'securite'
      },
      {
        id: 'chk_os_space_smart',
        label: 'Vérifier l’espace disque libre (> 15 %) et l’état SMART du SSD/HDD',
        category: 'logiciel'
      },
      {
        id: 'chk_os_startup_safe',
        label: 'Contrôler le Gestionnaire des tâches / programmes au démarrage (ou tester en Live USB)',
        category: 'logiciel'
      }
    ],
    suggestedKeywordsFr: ['disque', 'ssd', 'ram'],
    suggestedKeywordsEn: ['hard drive', 'ssd', 'ram']
  },
  {
    id: 'overheat_fan',
    title: 'Surchauffe, bruit & ventilation',
    categories: ['laptop', 'pc_tour'],
    keywords: [
      'chauffe',
      'surchauffe',
      'brulant',
      'ventilateur',
      'bruit',
      'souffle',
      'poussiere',
      'pate thermique',
      'nettoyage',
      'thermique',
      'eteint tout seul'
    ],
    questions: [
      {
        id: 'q_fan_shutdown',
        label: 'L’appareil s’éteint-il brusquement après quelques minutes d’usage intensif ?',
        tip: 'C’est la protection thermique du processeur lorsque l’air ne circule plus ou que la pâte est sèche.'
      },
      {
        id: 'q_fan_surface',
        label: 'Est-il souvent posé sur un lit, un coussin ou en présence d’animaux ?',
        tip: 'Explique une obstruction dense de peluches sur les ailettes du radiateur.'
      },
      {
        id: 'q_fan_rattling',
        label: 'Le bruit est-il un souffle fort continu ou un frottement/grincement ?',
        tip: 'Un grincement annonce un roulement de ventilateur grippé à nettoyer ou remplacer.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_fan_hold_blades',
        label: 'Bloquer les pales du ventilateur avec le doigt avant d’utiliser l’air sec (évite la surtension)',
        category: 'securite'
      },
      {
        id: 'chk_fan_dust_vents',
        label: 'Dépoussiérer les grilles d’aération, ailettes du radiateur et pales au pinceau + air sec',
        category: 'materiel'
      },
      {
        id: 'chk_fan_thermal_paste',
        label: 'Vérifier la température CPU et l’état de la pâte thermique si le radiateur est démonté',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['ventilateur', 'pate thermique'],
    suggestedKeywordsEn: ['fan', 'thermal paste']
  },
  {
    id: 'keyboard_ports',
    title: 'Clavier, pavé tactile, charnière & ports USB',
    categories: ['laptop', 'pc_tour'],
    keywords: [
      'clavier',
      'touche',
      'pave tactile',
      'trackpad',
      'charniere',
      'boitier',
      'souris',
      'port',
      'usb',
      'hdmi',
      'audio',
      'prise',
      'liquide'
    ],
    questions: [
      {
        id: 'q_kb_liquid',
        label: 'Du liquide (eau, café, jus) a-t-il touché le clavier ou les ports ?',
        tip: 'Le sucre ou l’oxydation nécessitent un nettoyage minutieux à l’alcool isopropylique (> 90 %).'
      },
      {
        id: 'q_kb_external_usb',
        label: 'Un clavier ou une souris USB externe fonctionne-t-il normalement ?',
        tip: 'Confirme que le système fonctionne et isole la panne sur le module clavier/pavé interne.'
      },
      {
        id: 'q_kb_which_keys',
        label: 'Est-ce une seule touche bloquée ou toute une rangée/le clavier entier ?',
        tip: 'Une rangée entière inopérante provient souvent d’une nappe partiellement déconnectée ou oxydée.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_kb_external_test',
        label: 'Tester avec un clavier/souris USB externe et vérifier les ports sur d’autres périphériques',
        category: 'materiel'
      },
      {
        id: 'chk_kb_ribbon_debris',
        label: 'Retirer les débris sous les touches et vérifier le verrouillage de la nappe clavier/trackpad',
        category: 'materiel'
      },
      {
        id: 'chk_kb_driver_lock',
        label: 'Vérifier qu’une touche Fn / verrouillage pavé tactile ou filtre clavier n’est pas activé',
        category: 'logiciel'
      }
    ],
    suggestedKeywordsFr: ['clavier', 'port'],
    suggestedKeywordsEn: ['keyboard', 'trackpad']
  },
  {
    id: 'wifi_network',
    title: 'Wi-Fi, réseau & Bluetooth',
    categories: ['laptop', 'pc_tour'],
    keywords: [
      'wifi',
      'wi-fi',
      'internet',
      'reseau',
      'connexion',
      'ethernet',
      'bluetooth',
      'avion',
      'pilote'
    ],
    questions: [
      {
        id: 'q_wifi_other_networks',
        label: 'L’appareil voit-il d’autres réseaux Wi-Fi (ex. partage de connexion téléphone) ?',
        tip: 'Permet d’écarter un souci spécifique au routeur de la maison vs la carte sans-fil.'
      },
      {
        id: 'q_wifi_airplane',
        label: 'Un bouton physique Wi-Fi ou raccourci mode Avion a-t-il été activé par erreur ?',
        tip: 'Très fréquent sur les portables Lenovo/HP/Dell via une touche Fn dédiée ou un loquet latéral.'
      },
      {
        id: 'q_wifi_password_privacy',
        label: 'Le participant sait-il son mot de passe Wi-Fi/compte sans avoir à nous le confier ?',
        tip: 'Toujours laisser le participant saisir ses propres mots de passe (confidentialité Loi 25).'
      }
    ],
    quickChecks: [
      {
        id: 'chk_wifi_no_password_store',
        label: 'Ne jamais noter ni conserver les mots de passe personnels du participant',
        category: 'securite'
      },
      {
        id: 'chk_wifi_switch_driver',
        label: 'Vérifier le commutateur Wi-Fi/mode Avion et le statut de la carte réseau dans l’OS',
        category: 'logiciel'
      },
      {
        id: 'chk_wifi_antenna_usb',
        label: 'Tester avec une clé Wi-Fi USB ou vérifier les fils d’antenne si le châssis est ouvert',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['wifi', 'carte reseau'],
    suggestedKeywordsEn: ['wifi', 'antenna']
  },
  {
    id: 'mobile_tablet_care',
    title: 'Spécificités cellulaire & tablette',
    categories: ['cellulaire', 'tablette'],
    keywords: [
      'cellulaire',
      'telephone',
      'iphone',
      'samsung',
      'galaxy',
      'pixel',
      'ipad',
      'tablette',
      'android',
      'tactile',
      'sim',
      'charge',
      'ecran',
      'batterie'
    ],
    questions: [
      {
        id: 'q_mob_unlock_backup',
        label: 'Le participant connaît-il son code PIN / verrouillage et a-t-il une sauvegarde cloud ou PC ?',
        tip: 'Utile pour tester le tactile, le son et éviter toute perte si une réinitialisation est envisagée.'
      },
      {
        id: 'q_mob_lint_port',
        label: 'Le câble de charge reste-t-il bien enclenché jusqu’au fond du port ?',
        tip: 'De la poussière tassée au fond du port USB-C/Lightning empêche le contact sans que le port soit cassé.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_mob_nonmetal_pick',
        label: 'Retirer la poussière du port de charge avec un cure-dent en bois/plastique (jamais en métal)',
        category: 'securite'
      },
      {
        id: 'chk_mob_force_restart',
        label: 'Tenter un redémarrage matériel forcé avant d’ouvrir un châssis collé',
        category: 'logiciel'
      }
    ],
    suggestedKeywordsFr: ['ecran', 'batterie'],
    suggestedKeywordsEn: ['screen', 'battery']
  },
  {
    id: 'desktop_tower_care',
    title: 'Spécificités PC tour (bureau)',
    categories: ['pc_tour'],
    keywords: [
      'tour',
      'bureau',
      'desktop',
      'carte mere',
      'carte graphique',
      'alimentation',
      'psu',
      'demarre',
      'ram',
      'affichage'
    ],
    questions: [
      {
        id: 'q_tower_psu_switch',
        label: 'L’interrupteur I/O à l’arrière du bloc d’alimentation (PSU) est-il bien sur I ?',
        tip: 'Vérification simple qui évite un démontage inutile.'
      },
      {
        id: 'q_tower_gpu_port',
        label: 'Le câble écran est-il branché sur la carte graphique dédiée (et non sur la carte mère) ?',
        tip: 'Sur un PC tour avec carte graphique, les sorties de la carte mère sont souvent désactivées.'
      }
    ],
    quickChecks: [
      {
        id: 'chk_tower_unplug_static',
        label: 'Débrancher le cordon secteur et toucher une partie métallique du boîtier (ESD)',
        category: 'securite'
      },
      {
        id: 'chk_tower_cables_ram',
        label: 'Vérifier les connecteurs ATX 24/8 broches et tester les barrettes RAM une par une',
        category: 'materiel'
      }
    ],
    suggestedKeywordsFr: ['alimentation', 'ram'],
    suggestedKeywordsEn: ['power supply', 'ram']
  }
];

const GENERAL_FALLBACK_QUESTIONS: DiagnosticQuestion[] = [
  {
    id: 'q_gen_reproduce',
    label: 'Quand et comment le problème se produit-il exactement devant le participant ?',
    tip: 'Reproduire le symptôme ensemble accélère le diagnostic et rassure le visiteur.'
  },
  {
    id: 'q_gen_recent_change',
    label: 'Y a-t-il eu un changement récent (transport, mise à jour, nouveau câble) ?',
    tip: 'Aide à distinguer une panne matérielle d’un dérèglement logiciel.'
  }
];

const GENERAL_FALLBACK_CHECKS: DiagnosticQuickCheck[] = [
  {
    id: 'chk_gen_safety',
    label: 'Débrancher l’alimentation et vérifier qu’aucun liquide ou batterie gonflée n’est présent',
    category: 'securite'
  },
  {
    id: 'chk_gen_cables',
    label: 'Contrôler les câbles, le chargeur et faire un redémarrage complet',
    category: 'materiel'
  }
];

const SEARCH_STOPWORDS = new Set([
  'le',
  'la',
  'les',
  'un',
  'une',
  'des',
  'de',
  'du',
  'd',
  'et',
  'ou',
  'avec',
  'pour',
  'sur',
  'dans',
  'mon',
  'ma',
  'mes',
  'son',
  'sa',
  'ses',
  'est',
  'sont',
  'ne',
  'pas',
  'plus',
  'tres',
  'trop',
  'tout',
  'pc',
  'appareil'
]);

/**
 * Analyse un ticket hors-ligne et retourne les questions à poser, points de contrôle prioritaires
 * et mots-clés FR/EN adaptés pour iFixit.
 */
export function getDiagnosticSuggestions(ticket: RepairTicket): DiagnosticSuggestionsResult {
  const symptomsText = Array.isArray(ticket.extraData?.symptoms) ? ticket.extraData.symptoms.join(' ') : '';
  const diagText = normalizeDiagnosticText(`${ticket.initialDiagnosis || ''} ${symptomsText}`);
  const objectText = normalizeDiagnosticText(ticket.objectName || '');

  const scored = DIAGNOSTIC_CHECKLIST_RULES.map((rule) => {
    if (rule.categories && !rule.categories.includes(ticket.objectCategory)) {
      return { rule, score: -1 };
    }
    if (rule.operatingSystems && !rule.operatingSystems.includes(ticket.operatingSystem)) {
      return { rule, score: -1 };
    }

    let score = 0;
    for (const kw of rule.keywords) {
      const normalizedKw = normalizeDiagnosticText(kw);
      if (!normalizedKw) continue;
      if (diagText.includes(normalizedKw)) score += 3;
      if (objectText.includes(normalizedKw)) score += 1;
    }

    if (score > 0 && rule.categories?.includes(ticket.objectCategory)) {
      score += 2;
    }
    if (score === 0 && rule.categories?.includes(ticket.objectCategory)) {
      score = 1;
    }

    return { rule, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const questionsMap = new Map<string, DiagnosticQuestion>();
  const checksMap = new Map<string, DiagnosticQuickCheck>();
  const keywordsFr = new Set<string>();
  const keywordsEn = new Set<string>();
  const matchedRuleIds: string[] = [];

  for (const { rule } of scored) {
    matchedRuleIds.push(rule.id);
    for (const q of rule.questions) {
      if (!questionsMap.has(q.id)) questionsMap.set(q.id, q);
    }
    for (const c of rule.quickChecks) {
      if (!checksMap.has(c.id)) checksMap.set(c.id, c);
    }
    for (const kw of rule.suggestedKeywordsFr) keywordsFr.add(kw);
    for (const kw of rule.suggestedKeywordsEn) keywordsEn.add(kw);
  }

  if (questionsMap.size === 0) {
    for (const q of GENERAL_FALLBACK_QUESTIONS) questionsMap.set(q.id, q);
  }
  if (checksMap.size === 0) {
    for (const c of GENERAL_FALLBACK_CHECKS) checksMap.set(c.id, c);
  }

  return {
    matchedRuleIds,
    questions: Array.from(questionsMap.values()),
    quickChecks: Array.from(checksMap.values()),
    suggestedKeywords: {
      fr: Array.from(keywordsFr),
      en: Array.from(keywordsEn)
    }
  };
}

/**
 * Construit des requêtes propres pour l'API iFixit à partir du modèle et des symptômes détectés.
 */
export function buildIfixitQueries(ticket: RepairTicket): { frQuery: string; enQuery: string } {
  const cleanTokens = (ticket.objectName || '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !SEARCH_STOPWORDS.has(normalizeDiagnosticText(t)));

  const baseDevice = cleanTokens.join(' ').trim() || (ticket.objectName || '').trim();
  const suggestions = getDiagnosticSuggestions(ticket);
  const firstFr = suggestions.suggestedKeywords.fr[0] || '';
  const firstEn = suggestions.suggestedKeywords.en[0] || '';

  const baseNorm = normalizeDiagnosticText(baseDevice);
  const frPart = firstFr && !baseNorm.includes(normalizeDiagnosticText(firstFr)) ? firstFr : '';
  const enPart = firstEn && !baseNorm.includes(normalizeDiagnosticText(firstEn)) ? firstEn : '';

  const frQuery = [baseDevice, frPart].filter(Boolean).join(' ').trim() || 'laptop';
  const enQuery = [baseDevice, enPart].filter(Boolean).join(' ').trim() || 'laptop';

  return { frQuery, enQuery };
}

// ============================================================================
// ARBRES DE DÉCISION & CHECKLISTS GUIDÉES PAR CATÉGORIE D'APPAREIL
// ============================================================================

export type DiagnosticDecisionNode =
  | {
      type: 'question';
      id: string;
      prompt: string;
      falcTip: string;
      yesNextId: string;
      noNextId: string;
    }
  | {
      type: 'leaf';
      id: string;
      cause: string;
      action: string;
      safetyWarning: string;
      quickCheckId?: string;
      guideKeyword?: string;
    };

export interface DiagnosticChecklistStep {
  id: string;
  title: string;
  detail: string;
  safetyWarning?: string;
  guideKeyword?: string;
}

export interface DiagnosticDecisionTreeDef {
  id: string;
  mode: 'tree' | 'checklist';
  title: string;
  keywords: string[];
  categories: DeviceCategory[];
  startNodeId: string;
  nodes: Record<string, DiagnosticDecisionNode>;
  checklistSteps?: DiagnosticChecklistStep[];
  checklistSafetyBanner?: string;
  checklistGuideKeyword?: string;
}

export const DIAGNOSTIC_DECISION_TREES: DiagnosticDecisionTreeDef[] = [
  // =========================================================================
  // 1. PORTABLE — Ne démarre pas / Alimentation
  // =========================================================================
  {
    id: 'laptop_power',
    mode: 'tree',
    title: 'Ne démarre pas',
    keywords: ['demarre', 'allume', 'power', 'aucun voyant', 'mort', 'alimentation', 'courant'],
    categories: ['laptop'],
    startNodeId: 'q_charger_led',
    nodes: {
      q_charger_led: {
        type: 'question',
        id: 'q_charger_led',
        prompt: 'Un voyant de charge s’allume-t-il quand le chargeur est branché ?',
        falcTip: 'Regardez près de la prise du portable ou sur le bouton Power.',
        yesNextId: 'q_fan_spin',
        noNextId: 'q_other_outlet',
      },
      q_other_outlet: {
        type: 'question',
        id: 'q_other_outlet',
        prompt: 'Le chargeur fonctionne-t-il sur une autre prise ou avec un autre chargeur compatible ?',
        falcTip: 'Testez une autre prise murale ou un bloc d’alimentation d’atelier de puissance équivalente.',
        yesNextId: 'leaf_dc_jack',
        noNextId: 'leaf_bad_charger',
      },
      q_fan_spin: {
        type: 'question',
        id: 'q_fan_spin',
        prompt: 'Entendez-vous le ventilateur ou voyez-vous le clavier s’éclairer ?',
        falcTip: 'Écoutez 5 secondes après avoir appuyé sur Power.',
        yesNextId: 'leaf_display_or_ram',
        noNextId: 'leaf_power_reset',
      },
      leaf_bad_charger: {
        type: 'leaf',
        id: 'leaf_bad_charger',
        cause: 'Bloc d’alimentation / chargeur défectueux',
        action: 'Tester avec un chargeur de rechange d’atelier ou vérifier le câble secteur.',
        safetyWarning: 'Ne pas utiliser de chargeur abîmé ou avec fil dénudé.',
        quickCheckId: 'chk_power_outlet_charger',
        guideKeyword: 'power adapter',
      },
      leaf_dc_jack: {
        type: 'leaf',
        id: 'leaf_dc_jack',
        cause: 'Port de charge ou circuit d’alimentation bloqué',
        action: 'Inspecter le connecteur de charge, retirer la batterie et maintenir Power 15 s (reset alimentation).',
        safetyWarning: 'Débrancher toute source d’alimentation avant d’ouvrir le boîtier.',
        quickCheckId: 'chk_power_drain_15s',
        guideKeyword: 'dc jack',
      },
      leaf_power_reset: {
        type: 'leaf',
        id: 'leaf_power_reset',
        cause: 'Carte mère figée ou batterie en court-circuit',
        action: 'Débrancher la batterie interne et tenter un démarrage sur secteur uniquement.',
        safetyWarning: 'Toucher une partie métallique (ESD) avant de débrancher la nappe batterie.',
        quickCheckId: 'chk_power_drain_15s',
        guideKeyword: 'battery',
      },
      leaf_display_or_ram: {
        type: 'leaf',
        id: 'leaf_display_or_ram',
        cause: 'Le portable démarre mais sans affichage (RAM ou écran)',
        action: 'Brancher un écran externe HDMI/USB-C et réinsérer les barrettes RAM.',
        safetyWarning: 'Couper la batterie avant de manipuler la RAM.',
        quickCheckId: 'chk_power_ram_cmos',
        guideKeyword: 'ram',
      },
    },
  },

  // =========================================================================
  // 2. PC TOUR — Ne démarre pas / Alimentation (zéro question batterie)
  // =========================================================================
  {
    id: 'desktop_power',
    mode: 'tree',
    title: 'Alimentation PC Tour',
    keywords: ['demarre', 'allume', 'power', 'alimentation', 'psu', 'tour', 'bips'],
    categories: ['pc_tour'],
    startNodeId: 'q_psu_switch',
    nodes: {
      q_psu_switch: {
        type: 'question',
        id: 'q_psu_switch',
        prompt: 'L’interrupteur arrière du bloc d’alimentation (I/O) est-il sur I et la prise murale active ?',
        falcTip: 'Vérifiez aussi le cordon secteur C13 et la barre d’alimentation.',
        yesNextId: 'q_tower_fans',
        noNextId: 'leaf_psu_cable',
      },
      q_tower_fans: {
        type: 'question',
        id: 'q_tower_fans',
        prompt: 'Les ventilateurs ou les témoins lumineux de la carte mère s’allument-ils ?',
        falcTip: 'Regardez à travers la grille ou après ouverture du panneau latéral (hors contact).',
        yesNextId: 'q_tower_beeps',
        noNextId: 'leaf_psu_dead',
      },
      q_tower_beeps: {
        type: 'question',
        id: 'q_tower_beeps',
        prompt: 'Un écran branché sur la carte graphique dédiée reste-t-il noir ?',
        falcTip: 'Sur une tour avec carte graphique, les ports vidéo de la carte mère sont souvent inactifs.',
        yesNextId: 'leaf_tower_ram_gpu',
        noNextId: 'leaf_tower_boot',
      },
      leaf_psu_cable: {
        type: 'leaf',
        id: 'leaf_psu_cable',
        cause: 'Interrupteur PSU coupé ou câble secteur défectueux',
        action: 'Basculer l’interrupteur sur I et tester avec un cordon secteur C13 d’atelier.',
        safetyWarning: 'Ne jamais ouvrir le bloc d’alimentation (condensateurs haute tension).',
        quickCheckId: 'chk_tower_unplug_static',
        guideKeyword: 'power supply',
      },
      leaf_psu_dead: {
        type: 'leaf',
        id: 'leaf_psu_dead',
        cause: 'Bloc d’alimentation (PSU) HS, câble ATX desserré ou bouton Power',
        action: 'Débrancher le secteur, vérifier les broches 24-pin / CPU 8-pin et tester un PSU d’atelier.',
        safetyWarning: 'Débrancher impérativement la prise murale et toucher le boîtier (ESD).',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'power supply',
      },
      leaf_tower_ram_gpu: {
        type: 'leaf',
        id: 'leaf_tower_ram_gpu',
        cause: 'RAM mal insérée, carte graphique ou sortie vidéo incorrecte',
        action: 'Tester les barrettes RAM une par une et vérifier la sortie vidéo de la carte graphique.',
        safetyWarning: 'Couper le courant secteur avant de toucher RAM ou carte PCIe.',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'ram',
      },
      leaf_tower_boot: {
        type: 'leaf',
        id: 'leaf_tower_boot',
        cause: 'Alimentation OK — poursuivre sur la piste Démarrage / Disque',
        action: 'Vérifier la détection du disque dans le BIOS et basculer sur la piste Démarrage / OS.',
        safetyWarning: 'Vérifier les branchements SATA/alimentation des disques hors tension.',
        quickCheckId: 'chk_os_space_smart',
        guideKeyword: 'hard drive',
      },
    },
  },

  // =========================================================================
  // 3. PORTABLE — Batterie / Charge
  // =========================================================================
  {
    id: 'laptop_battery',
    mode: 'tree',
    title: 'Batterie / Charge',
    keywords: ['batterie', 'charge', 'autonomie', 'se decharge', 'gonfle', 'chargeur'],
    categories: ['laptop'],
    startNodeId: 'q_swollen',
    nodes: {
      q_swollen: {
        type: 'question',
        id: 'q_swollen',
        prompt: 'Le boîtier ou le pavé tactile semble-t-il bombé ou soulevé ?',
        falcTip: 'Vérifiez si le dessous ou le clavier est déformé : signe de batterie gonflée.',
        yesNextId: 'leaf_swollen_battery',
        noNextId: 'q_runs_on_ac',
      },
      q_runs_on_ac: {
        type: 'question',
        id: 'q_runs_on_ac',
        prompt: 'L’appareil reste-t-il allumé lorsque le chargeur est branché ?',
        falcTip: 'S’il s’éteint dès qu’on débranche le fil, la batterie ne tient plus.',
        yesNextId: 'leaf_worn_battery',
        noNextId: 'leaf_charge_port',
      },
      leaf_swollen_battery: {
        type: 'leaf',
        id: 'leaf_swollen_battery',
        cause: 'Batterie gonflée — risque sécurité',
        action: 'Retirer la batterie délicatement sans la percer et la placer en bac de recyclage sécurisé.',
        safetyWarning: 'NE JAMAIS percer, plier ou chauffer une batterie gonflée.',
        quickCheckId: 'chk_batt_safety_disconnect',
        guideKeyword: 'battery',
      },
      leaf_worn_battery: {
        type: 'leaf',
        id: 'leaf_worn_battery',
        cause: 'Batterie usée en fin de vie',
        action: 'Vérifier la puissance du chargeur (W) puis l’usure batterie et proposer une pièce de rechange.',
        safetyWarning: 'Débrancher le chargeur avant de retirer la batterie interne.',
        quickCheckId: 'chk_batt_cable_health',
        guideKeyword: 'battery replacement',
      },
      leaf_charge_port: {
        type: 'leaf',
        id: 'leaf_charge_port',
        cause: 'Port de charge encrassé, câble lâche ou dessoudé',
        action: 'Nettoyer doucement les poussières du port (cure-dent non métallique) et tester le jeu.',
        safetyWarning: 'Ne pas utiliser d’objet métallique dans un port alimenté.',
        quickCheckId: 'chk_batt_port_clean',
        guideKeyword: 'charging port',
      },
    },
  },

  // =========================================================================
  // 4. PORTABLE & PC TOUR — Écran / Affichage (sans clavier ni charnière)
  // =========================================================================
  {
    id: 'pc_display',
    mode: 'tree',
    title: 'Écran / Affichage',
    keywords: ['ecran', 'affichage', 'carte video', 'moniteur', 'dalle', 'fissure', 'scintille', 'lignes', 'luminosite'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_cracked',
    nodes: {
      q_cracked: {
        type: 'question',
        id: 'q_cracked',
        prompt: 'La vitre ou la dalle présente-t-elle des fissures, taches d’encre ou lignes permanentes ?',
        falcTip: 'Observez l’écran incliné sous une lumière vive.',
        yesNextId: 'leaf_cracked_panel',
        noNextId: 'q_ext_monitor',
      },
      q_ext_monitor: {
        type: 'question',
        id: 'q_ext_monitor',
        prompt: 'Un écran externe (HDMI / DisplayPort / VGA) affiche-t-il une image normale ?',
        falcTip: 'Branchez un moniteur d’atelier pour isoler carte graphique vs écran.',
        yesNextId: 'q_flashlight',
        noNextId: 'leaf_gpu_or_board',
      },
      q_flashlight: {
        type: 'question',
        id: 'q_flashlight',
        prompt: 'Voit-on faiblement l’image en éclairant l’écran avec une lampe de poche ?',
        falcTip: 'Approchez une lampe contre la dalle pour tester le rétroéclairage.',
        yesNextId: 'leaf_backlight',
        noNextId: 'leaf_internal_panel',
      },
      leaf_cracked_panel: {
        type: 'leaf',
        id: 'leaf_cracked_panel',
        cause: 'Dalle LCD physiquement fissurée',
        action: 'Noter la référence exacte de la dalle pour commande et proposer l’usage temporaire sur moniteur externe.',
        safetyWarning: 'Éviter d’appuyer sur les fissures (éclats de verre / liquide LCD).',
        quickCheckId: 'chk_screen_external_test',
        guideKeyword: 'screen',
      },
      leaf_backlight: {
        type: 'leaf',
        id: 'leaf_backlight',
        cause: 'Panne de rétroéclairage ou nappe eDP desserrée',
        action: 'Vérifier la nappe vidéo côté carte mère et le fusible rétroéclairage.',
        safetyWarning: 'Débrancher impérativement la batterie avant de manipuler la nappe eDP.',
        quickCheckId: 'chk_screen_battery_off',
        guideKeyword: 'display cable',
      },
      leaf_internal_panel: {
        type: 'leaf',
        id: 'leaf_internal_panel',
        cause: 'Nappe vidéo pincée ou dalle LCD défectueuse',
        action: 'Tester si l’image bouge avec l’angle de charnière et réinsérer la nappe vidéo hors tension.',
        safetyWarning: 'Débrancher impérativement la batterie avant de toucher le câble eDP.',
        quickCheckId: 'chk_screen_touch_flex',
        guideKeyword: 'screen',
      },
      leaf_gpu_or_board: {
        type: 'leaf',
        id: 'leaf_gpu_or_board',
        cause: 'Mémoire RAM, câble vidéo ou carte graphique / carte mère',
        action: 'Tester un autre câble vidéo, nettoyer les contacts RAM et tester une barrette à la fois.',
        safetyWarning: 'Manipuler la RAM hors tension avec protection ESD.',
        quickCheckId: 'chk_tower_cables_ram',
        guideKeyword: 'ram',
      },
    },
  },

  // =========================================================================
  // 5. PORTABLE — Clavier / Pavé tactile / Charnière
  // =========================================================================
  {
    id: 'laptop_input_hinge',
    mode: 'tree',
    title: 'Clavier / Pavé / Charnière',
    keywords: ['clavier', 'touche', 'pave', 'trackpad', 'charniere', 'boitier', 'coque', 'vis', 'liquide'],
    categories: ['laptop'],
    startNodeId: 'q_hinge_damage',
    nodes: {
      q_hinge_damage: {
        type: 'question',
        id: 'q_hinge_damage',
        prompt: 'Le boîtier s’ouvre-t-il ou se décolle-t-il près des charnières ?',
        falcTip: 'Vérifiez si le plastique craque ou résiste quand on bouge le couvercle.',
        yesNextId: 'leaf_hinge_damage',
        noNextId: 'q_liquid_spill',
      },
      q_liquid_spill: {
        type: 'question',
        id: 'q_liquid_spill',
        prompt: 'Y a-t-il eu du liquide renversé ou des touches collantes ?',
        falcTip: 'Café, eau ou jus peuvent oxyder la membrane et la carte mère.',
        yesNextId: 'leaf_keyboard_liquid',
        noNextId: 'q_usb_keyboard',
      },
      q_usb_keyboard: {
        type: 'question',
        id: 'q_usb_keyboard',
        prompt: 'Un clavier ou une souris USB externe fonctionne-t-il normalement ?',
        falcTip: 'Branchez un périphérique USB d’atelier pour isoler matériel vs système.',
        yesNextId: 'leaf_keyboard_hardware',
        noNextId: 'leaf_keyboard_software',
      },
      leaf_hinge_damage: {
        type: 'leaf',
        id: 'leaf_hinge_damage',
        cause: 'Charnière grippée ou inserts de boîtier arrachés',
        action: 'Desserrer légèrement l’écrou de charnière si accessible et évaluer si un recollage/remplacement capot est possible.',
        safetyWarning: 'Ne pas forcer l’ouverture du couvercle : risque immédiat de briser la dalle.',
        quickCheckId: 'chk_screen_touch_flex',
        guideKeyword: 'hinge',
      },
      leaf_keyboard_liquid: {
        type: 'leaf',
        id: 'leaf_keyboard_liquid',
        cause: 'Oxydation ou court-circuit suite à liquide sur clavier',
        action: 'Débrancher la batterie, inspecter la carte mère et nettoyer les traces à l’alcool isopropylique > 90 %.',
        safetyWarning: 'Ne pas remettre sous tension tant que toute trace d’humidité ou de sucre n’est pas séchée.',
        quickCheckId: 'chk_kb_ribbon_debris',
        guideKeyword: 'keyboard',
      },
      leaf_keyboard_hardware: {
        type: 'leaf',
        id: 'leaf_keyboard_hardware',
        cause: 'Nappe clavier/pavé débranchée ou clavier interne HS',
        action: 'Vérifier les raccourcis clavier/pavé (Fn), nettoyer sous les touches et réinsérer la nappe interne.',
        safetyWarning: 'Manipuler les loquets ZIF des nappes très délicatement (fragiles).',
        quickCheckId: 'chk_kb_external_test',
        guideKeyword: 'keyboard',
      },
      leaf_keyboard_software: {
        type: 'leaf',
        id: 'leaf_keyboard_software',
        cause: 'Blocage système, pilote ou accessibilité clavier activée',
        action: 'Vérifier touches filtres/verrouillage pavé tactile ou tester en Live USB Linux.',
        safetyWarning: 'Sauvegarder les réglages avant toute réinstallation de pilotes.',
        quickCheckId: 'chk_kb_driver_lock',
        guideKeyword: 'trackpad',
      },
    },
  },

  // =========================================================================
  // 6. PORTABLE & PC TOUR — Démarrage système / Écran bleu / Disque
  // =========================================================================
  {
    id: 'pc_boot_disk',
    mode: 'tree',
    title: 'Démarrage / Disque / Écran bleu',
    keywords: ['demarrage', 'bleu', 'boucle', 'logo', 'disque', 'ssd', 'hdd', 'uefi', 'bios', 'reinstaller'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_disk_bios',
    nodes: {
      q_disk_bios: {
        type: 'question',
        id: 'q_disk_bios',
        prompt: 'Le disque SSD/HDD apparaît-il dans le BIOS / UEFI ou en session Live USB ?',
        falcTip: 'Entrez dans le BIOS (F2, F12, Del) ou démarrez une clé Live USB d’atelier.',
        yesNextId: 'q_disk_smart',
        noNextId: 'leaf_disk_missing',
      },
      q_disk_smart: {
        type: 'question',
        id: 'q_disk_smart',
        prompt: 'L’état SMART signale-t-il des erreurs ou le disque fait-il des cliquetis ?',
        falcTip: 'Vérifiez l’état SMART via l’utilitaire Disques en Live USB avant toute écriture.',
        yesNextId: 'leaf_disk_failing',
        noNextId: 'leaf_os_corrupted',
      },
      leaf_disk_missing: {
        type: 'leaf',
        id: 'leaf_disk_missing',
        cause: 'Disque non détecté, déconnecté ou défaillant',
        action: 'Réinsérer le connecteur M.2 / SATA hors tension ; si toujours absent, proposer un SSD neuf.',
        safetyWarning: 'Débrancher secteur et batterie avant de toucher le stockage.',
        quickCheckId: 'chk_os_space_smart',
        guideKeyword: 'ssd',
      },
      leaf_disk_failing: {
        type: 'leaf',
        id: 'leaf_disk_failing',
        cause: 'Disque en fin de vie — sauvegarde urgente',
        action: 'Copier en priorité les données du visiteur sur un support externe via Live USB, puis remplacer par un SSD.',
        safetyWarning: 'Éviter les tests intensifs ou mises à jour tant que les fichiers ne sont pas sauvés.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'hard drive',
      },
      leaf_os_corrupted: {
        type: 'leaf',
        id: 'leaf_os_corrupted',
        cause: 'Système d’exploitation corrompu ou mise à jour bloquée',
        action: 'Confirmer la sauvegarde des données, puis réparer le démarrage ou basculer sur la checklist Réinstallation / Linux.',
        safetyWarning: 'Sauvegarde obligatoire des documents personnels avant toute réinstallation.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'ssd',
      },
    },
  },

  // =========================================================================
  // 7. PORTABLE & PC TOUR — Surchauffe / Ventilateur / Bruit
  // =========================================================================
  {
    id: 'pc_overheat',
    mode: 'tree',
    title: 'Chauffe / Ventilateur',
    keywords: ['chauffe', 'surchauffe', 'brulant', 'ventilateur', 'bruit', 'poussiere', 'thermique', 'depoussierage'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_fan_grind',
    nodes: {
      q_fan_grind: {
        type: 'question',
        id: 'q_fan_grind',
        prompt: 'Le ventilateur émet-il un frottement mécanique ou un grincement anormal ?',
        falcTip: 'Distinguer un fort souffle d’air d’un roulement qui claque ou grince.',
        yesNextId: 'leaf_fan_dead',
        noNextId: 'q_airflow',
      },
      q_airflow: {
        type: 'question',
        id: 'q_airflow',
        prompt: 'La grille d’aération est-elle obstruée ou l’air sort-il brûlant ?',
        falcTip: 'Approchez la main de la sortie d’air ou observez les ailettes du radiateur.',
        yesNextId: 'leaf_dust_paste',
        noNextId: 'leaf_cpu_load',
      },
      leaf_dust_paste: {
        type: 'leaf',
        id: 'leaf_dust_paste',
        cause: 'Poussière accumulée et pâte thermique sèche',
        action: 'Dépoussiérer radiateur et ventilateur puis renouveler la pâte thermique si démonté.',
        safetyWarning: 'Maintenir les pales du ventilateur immobiles pendant le soufflage.',
        quickCheckId: 'chk_fan_hold_blades',
        guideKeyword: 'fan thermal paste',
      },
      leaf_fan_dead: {
        type: 'leaf',
        id: 'leaf_fan_dead',
        cause: 'Ventilateur grippé ou roulement défaillant',
        action: 'Inspecter si un débris bloque les pales ; sinon commander un ventilateur de rechange.',
        safetyWarning: 'Débrancher la batterie avant de déconnecter le ventilateur.',
        quickCheckId: 'chk_fan_dust_vents',
        guideKeyword: 'fan',
      },
      leaf_cpu_load: {
        type: 'leaf',
        id: 'leaf_cpu_load',
        cause: 'Charge CPU excessive ou sonde thermique',
        action: 'Vérifier les processus gourmands au Gestionnaire des tâches / Moniteur système.',
        safetyWarning: 'Ne pas fermer les grilles d’aération pendant le test.',
        quickCheckId: 'chk_os_startup_safe',
        guideKeyword: 'fan',
      },
    },
  },

  // =========================================================================
  // 8. PORTABLE & PC TOUR — Wi-Fi / Ports / Audio / Imprimante
  // =========================================================================
  {
    id: 'pc_connectivity_ports',
    mode: 'tree',
    title: 'Wi-Fi / Ports / Audio / Imprimante',
    keywords: ['wifi', 'wi-fi', 'bluetooth', 'imprimante', 'port', 'usb', 'hdmi', 'audio', 'son', 'micro', 'camera'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: 'q_physical_port',
    nodes: {
      q_physical_port: {
        type: 'question',
        id: 'q_physical_port',
        prompt: 'Le souci concerne-t-il une prise physique (USB, prise audio, HDMI) plutôt que le sans-fil ?',
        falcTip: 'Branchez une clé USB ou un casque sain pour tester la prise.',
        yesNextId: 'leaf_port_hardware',
        noNextId: 'q_airplane',
      },
      q_airplane: {
        type: 'question',
        id: 'q_airplane',
        prompt: 'Le mode Avion ou l’interrupteur Wi-Fi matériel est-il désactivé ?',
        falcTip: 'Regardez la touche Fn + Wi-Fi ou le bouton latéral du portable.',
        yesNextId: 'q_other_network',
        noNextId: 'leaf_airplane_fix',
      },
      q_other_network: {
        type: 'question',
        id: 'q_other_network',
        prompt: 'D’autres réseaux Wi-Fi (ex. partage de connexion) ou périphériques apparaissent-ils ?',
        falcTip: 'Aide à distinguer une panne matérielle de la carte d’un souci de pilote ou d’imprimante.',
        yesNextId: 'leaf_printer_or_profile',
        noNextId: 'leaf_driver_card',
      },
      leaf_port_hardware: {
        type: 'leaf',
        id: 'leaf_port_hardware',
        cause: 'Port USB / audio encrassé, pilote manquant ou soudure lâche',
        action: 'Inspecter les broches à la lampe, tester un autre port et vérifier le périphérique dans l’OS.',
        safetyWarning: 'Ne jamais insérer d’outil métallique dans un port alimenté.',
        quickCheckId: 'chk_kb_external_test',
        guideKeyword: 'usb port',
      },
      leaf_airplane_fix: {
        type: 'leaf',
        id: 'leaf_airplane_fix',
        cause: 'Wi-Fi / Bluetooth coupé par raccourci clavier ou mode Avion',
        action: 'Réactiver le commutateur sans-fil et tester la connexion réseau.',
        safetyWarning: 'Ne jamais enregistrer ou conserver les mots de passe personnels du visiteur.',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'wireless card',
      },
      leaf_printer_or_profile: {
        type: 'leaf',
        id: 'leaf_printer_or_profile',
        cause: 'Profil réseau, jumelage Bluetooth ou file d’impression bloquée',
        action: 'Oublier et recréer le profil Wi-Fi/Bluetooth ou réinstaller l’imprimante sur le réseau.',
        safetyWarning: 'Laisser le visiteur saisir lui-même ses mots de passe (Loi 25).',
        quickCheckId: 'chk_wifi_switch_driver',
        guideKeyword: 'wifi',
      },
      leaf_driver_card: {
        type: 'leaf',
        id: 'leaf_driver_card',
        cause: 'Pilote réseau absent ou carte Wi-Fi / antenne débranchée',
        action: 'Réinstaller le pilote réseau ou vérifier le câble d’antenne / carte M.2 (ou clé Wi-Fi USB).',
        safetyWarning: 'Couper la batterie avant d’ouvrir le capot arrière.',
        quickCheckId: 'chk_wifi_antenna_usb',
        guideKeyword: 'wifi card',
      },
    },
  },

  // =========================================================================
  // 9. CELLULAIRE & TABLETTE — Charge / Batterie / Port
  // =========================================================================
  {
    id: 'mobile_charge_battery',
    mode: 'tree',
    title: 'Charge / Batterie / Port',
    keywords: ['charge', 'batterie', 'port', 'cable', 'faux contact', 'gonfle', 'vide vite', 'usb-c', 'lightning'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_swollen',
    nodes: {
      q_mobile_swollen: {
        type: 'question',
        id: 'q_mobile_swollen',
        prompt: 'La vitre ou le dos de l’appareil se soulève-t-il (signe de batterie gonflée) ?',
        falcTip: 'Regardez le profil de l’appareil à hauteur des yeux sur la table.',
        yesNextId: 'leaf_mobile_swollen',
        noNextId: 'q_mobile_lint',
      },
      q_mobile_lint: {
        type: 'question',
        id: 'q_mobile_lint',
        prompt: 'Le câble a-t-il du jeu ou ne s’enfonce-t-il pas complètement dans le port ?',
        falcTip: 'De la poussière de poche tassée bloque très souvent le fond du port USB-C / Lightning.',
        yesNextId: 'leaf_mobile_port_lint',
        noNextId: 'q_mobile_cable',
      },
      q_mobile_cable: {
        type: 'question',
        id: 'q_mobile_cable',
        prompt: 'L’appareil charge-t-il avec un câble et un bloc secteur d’atelier certifiés ?',
        falcTip: 'Laisser branché 10 minutes si la batterie était totalement à plat.',
        yesNextId: 'leaf_mobile_bad_cable',
        noNextId: 'leaf_mobile_battery_port',
      },
      leaf_mobile_swollen: {
        type: 'leaf',
        id: 'leaf_mobile_swollen',
        cause: 'Batterie gonflée — risque sécurité',
        action: 'Ne plus brancher l’appareil ; orienter vers un atelier spécialisé pour retrait sécurisé.',
        safetyWarning: 'NE JAMAIS presser l’écran, chauffer ou percer une batterie lithium gonflée.',
        quickCheckId: 'chk_batt_safety_disconnect',
        guideKeyword: 'battery',
      },
      leaf_mobile_port_lint: {
        type: 'leaf',
        id: 'leaf_mobile_port_lint',
        cause: 'Port de charge encrassé par des fibres / poussières',
        action: 'Éteindre l’appareil et déloger doucement les poussières avec un cure-dent bois/plastique.',
        safetyWarning: 'Jamais d’aiguille métallique : risque de court-circuiter les broches.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'charging port',
      },
      leaf_mobile_bad_cable: {
        type: 'leaf',
        id: 'leaf_mobile_bad_cable',
        cause: 'Câble ou adaptateur du participant défectueux',
        action: 'Confirmer avec le participant que la charge fonctionne avec un câble sain.',
        safetyWarning: 'Éviter les câbles effilochés ou surchauffant.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'charging port',
      },
      leaf_mobile_battery_port: {
        type: 'leaf',
        id: 'leaf_mobile_battery_port',
        cause: 'Batterie hors service ou connecteur de charge endommagé',
        action: 'Inspecter la santé batterie dans les réglages (si allumé) et proposer pièce de rechange ou boutique.',
        safetyWarning: 'Ne pas chauffer excessivement un boîtier collé sans outil adapté.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'battery',
      },
    },
  },

  // =========================================================================
  // 10. CELLULAIRE & TABLETTE — Écran / Tactile
  // =========================================================================
  {
    id: 'mobile_display_touch',
    mode: 'tree',
    title: 'Écran / Tactile',
    keywords: ['ecran', 'tactile', 'vitre', 'fissure', 'noir', 'appuie seul', 'lignes', 'taches'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_cracked',
    nodes: {
      q_mobile_cracked: {
        type: 'question',
        id: 'q_mobile_cracked',
        prompt: 'La vitre ou l’écran présente-t-il des fissures, taches noires ou lignes colorées ?',
        falcTip: 'Vérifiez aussi sous une lumière oblique si l’écran OLED sous la vitre est intact.',
        yesNextId: 'leaf_mobile_cracked',
        noNextId: 'q_mobile_vibrates',
      },
      q_mobile_vibrates: {
        type: 'question',
        id: 'q_mobile_vibrates',
        prompt: 'L’appareil vibre-t-il ou sonne-t-il lors d’un appel ou au branchement du chargeur ?',
        falcTip: 'Permet de savoir si le téléphone est allumé mais avec un affichage/tactile bloqué.',
        yesNextId: 'q_mobile_force_restart',
        noNextId: 'leaf_mobile_check_charge',
      },
      q_mobile_force_restart: {
        type: 'question',
        id: 'q_mobile_force_restart',
        prompt: 'Un redémarrage matériel forcé (combinaison de boutons) rétablit-il l’image / tactile ?',
        falcTip: 'Maintenir les touches Volume + Power selon le modèle pendant 10-15 secondes.',
        yesNextId: 'leaf_mobile_glitch_fixed',
        noNextId: 'leaf_mobile_panel_flex',
      },
      leaf_mobile_cracked: {
        type: 'leaf',
        id: 'leaf_mobile_cracked',
        cause: 'Écran / bloc tactile fissuré à remplacer',
        action: 'Identifier le modèle exact pour commande de pièce et vérifier la sauvegarde avant ouverture.',
        safetyWarning: 'Protéger avec du ruban adhésif large si la vitre s’effrite.',
        quickCheckId: 'chk_mob_unlock_backup',
        guideKeyword: 'screen',
      },
      leaf_mobile_glitch_fixed: {
        type: 'leaf',
        id: 'leaf_mobile_glitch_fixed',
        cause: 'Blocage logiciel de l’affichage / tactile',
        action: 'Vérifier l’espace de stockage libre et les mises à jour pour éviter que le gel revienne.',
        safetyWarning: 'Retirer toute protection d’écran fissurée ou humide qui perturbe le tactile.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'screen',
      },
      leaf_mobile_panel_flex: {
        type: 'leaf',
        id: 'leaf_mobile_panel_flex',
        cause: 'Nappe écran déconnectée (suite à chute) ou dalle HS',
        action: 'Référencer le modèle pour remplacement d’écran ou réinsertion de nappe en atelier.',
        safetyWarning: 'Débrancher la batterie dès l’ouverture avant toute manipulation de nappe.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'screen',
      },
      leaf_mobile_check_charge: {
        type: 'leaf',
        id: 'leaf_mobile_check_charge',
        cause: 'Appareil éteint ou batterie vide',
        action: 'Basculer sur la piste Charge / Batterie / Port pour vérifier port et alimentation.',
        safetyWarning: 'Inspecter si la batterie est gonflée avant de rebrancher.',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'battery',
      },
    },
  },

  // =========================================================================
  // 11. CELLULAIRE & TABLETTE — Lent / Stockage plein / Mises à jour
  // =========================================================================
  {
    id: 'mobile_slow_storage',
    mode: 'tree',
    title: 'Lent / Stockage / Applis',
    keywords: ['lent', 'stockage', 'sature', 'plein', 'memoire', 'applications', 'plantent', 'mise a jour'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_storage_full',
    nodes: {
      q_mobile_storage_full: {
        type: 'question',
        id: 'q_mobile_storage_full',
        prompt: 'Le stockage interne est-il rempli à plus de 90 % ?',
        falcTip: 'Vérifiez dans Réglages > Stockage (photos, vidéos, messageries).',
        yesNextId: 'leaf_mobile_storage_full',
        noNextId: 'q_mobile_single_app',
      },
      q_mobile_single_app: {
        type: 'question',
        id: 'q_mobile_single_app',
        prompt: 'Le problème concerne-t-il surtout une ou deux applications précises ?',
        falcTip: 'Tester plusieurs applis avec le participant.',
        yesNextId: 'leaf_mobile_app_cache',
        noNextId: 'leaf_mobile_os_update',
      },
      leaf_mobile_storage_full: {
        type: 'leaf',
        id: 'leaf_mobile_storage_full',
        cause: 'Mémoire de stockage saturée',
        action: 'Transférer les photos/vidéos sur clé ou ordinateur du participant puis vider les caches et fichiers supprimés.',
        safetyWarning: 'Ne jamais supprimer de photos sans sauvegarde confirmée sur un autre support.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'storage',
      },
      leaf_mobile_app_cache: {
        type: 'leaf',
        id: 'leaf_mobile_app_cache',
        cause: 'Cache d’application corrompu ou version obsolète',
        action: 'Vider le cache de l’appli (Android) ou la mettre à jour / réinstaller avec le participant.',
        safetyWarning: 'Vérifier que le participant connaît son identifiant avant de réinstaller une appli.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'app',
      },
      leaf_mobile_os_update: {
        type: 'leaf',
        id: 'leaf_mobile_os_update',
        cause: 'Système encombré ou mise à jour en attente',
        action: 'Redémarrer complètement l’appareil, appliquer les mises à jour ou envisager une réinitialisation après sauvegarde.',
        safetyWarning: 'Loi 25 : sauvegarder et vérifier Apple ID / compte Google avant toute réinitialisation.',
        quickCheckId: 'chk_os_backup_first',
        guideKeyword: 'reset',
      },
    },
  },

  // =========================================================================
  // 12. CELLULAIRE & TABLETTE — Wi-Fi / Réseau / Son / Caméra
  // =========================================================================
  {
    id: 'mobile_network_audio',
    mode: 'tree',
    title: 'Wi-Fi / Réseau / Son / Caméra',
    keywords: ['wifi', 'cellulaire', 'sim', 'bluetooth', 'son', 'micro', 'camera', 'bouton'],
    categories: ['cellulaire', 'tablette'],
    startNodeId: 'q_mobile_audio_or_net',
    nodes: {
      q_mobile_audio_or_net: {
        type: 'question',
        id: 'q_mobile_audio_or_net',
        prompt: 'Le problème concerne-t-il le son, le micro ou la caméra (plutôt que le Wi-Fi / réseau) ?',
        falcTip: 'Permet d’orienter vers le nettoyage des grilles ou vers les réglages réseau.',
        yesNextId: 'q_mobile_grilles',
        noNextId: 'q_mobile_airplane',
      },
      q_mobile_grilles: {
        type: 'question',
        id: 'q_mobile_grilles',
        prompt: 'Les grilles du micro/haut-parleur ou la lentille caméra semblent-elles obstruées ou couvertes ?',
        falcTip: 'Vérifiez les coques épaisses, films protecteurs ou poussières dans les grilles.',
        yesNextId: 'leaf_mobile_clean_grille',
        noNextId: 'leaf_mobile_audio_perms',
      },
      q_mobile_airplane: {
        type: 'question',
        id: 'q_mobile_airplane',
        prompt: 'Le mode Avion est-il bien désactivé et la carte SIM reconnue ?',
        falcTip: 'Testez aussi d’oublier puis reconnecter le Wi-Fi (ou tester un autre réseau).',
        yesNextId: 'leaf_mobile_reset_net',
        noNextId: 'leaf_mobile_sim_airplane',
      },
      leaf_mobile_clean_grille: {
        type: 'leaf',
        id: 'leaf_mobile_clean_grille',
        cause: 'Obstruction physique (coque, film ou poussières)',
        action: 'Retirer la coque/film gênant et brosser délicatement la grille à sec sans objet pointu.',
        safetyWarning: 'Ne jamais enfoncer d’aiguille dans le trou du micro (perce la membrane).',
        quickCheckId: 'chk_mob_nonmetal_pick',
        guideKeyword: 'speaker',
      },
      leaf_mobile_audio_perms: {
        type: 'leaf',
        id: 'leaf_mobile_audio_perms',
        cause: 'Réglage volume/Bluetooth, autorisation d’appli ou module HS',
        action: 'Couper le Bluetooth (casque encore jumelé), vérifier les autorisations micro/caméra et tester avec le magnétophone.',
        safetyWarning: 'Ne pas ouvrir l’appareil sans accord pour une pièce de rechange identifiée.',
        quickCheckId: 'chk_mob_force_restart',
        guideKeyword: 'speaker',
      },
      leaf_mobile_sim_airplane: {
        type: 'leaf',
        id: 'leaf_mobile_sim_airplane',
        cause: 'Mode Avion actif ou mauvais contact carte SIM',
        action: 'Désactiver le mode Avion, éjecter/nettoyer et réinsérer le tiroir SIM.',
        safetyWarning: 'Utiliser la broche d’éjection SIM dans le bon orifice (ne pas confondre avec le micro).',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'sim',
      },
      leaf_mobile_reset_net: {
        type: 'leaf',
        id: 'leaf_mobile_reset_net',
        cause: 'Paramètres réseau ou antenne Wi-Fi / Bluetooth',
        action: 'Oublier le réseau ou réinitialiser uniquement les réglages réseau avec le participant.',
        safetyWarning: 'Prévenir le participant que les mots de passe Wi-Fi enregistrés seront à ressaisir.',
        quickCheckId: 'chk_wifi_no_password_store',
        guideKeyword: 'wifi',
      },
    },
  },

  // =========================================================================
  // 13. AUTRE (imprimante, console, périphérique...)
  // =========================================================================
  {
    id: 'other_general',
    mode: 'tree',
    title: 'Diagnostic appareil / périphérique',
    keywords: ['autre', 'imprimante', 'console', 'bourrage', 'mecanique', 'connexion', 'cable', 'configuration', 'entretien'],
    categories: ['autre'],
    startNodeId: 'q_other_power',
    nodes: {
      q_other_power: {
        type: 'question',
        id: 'q_other_power',
        prompt: 'L’appareil s’allume-t-il ou présente-t-il un témoin lumineux ?',
        falcTip: 'Vérifiez le câble d’alimentation, le fusible de prise ou le bloc secteur.',
        yesNextId: 'q_other_mech',
        noNextId: 'leaf_other_power',
      },
      q_other_mech: {
        type: 'question',
        id: 'q_other_mech',
        prompt: 'Y a-t-il un blocage mécanique, bourrage ou encrassement visible ?',
        falcTip: 'Rouleaux d’imprimante, lecteur, ventilateur encrassé, pièce desserrée.',
        yesNextId: 'leaf_other_mech',
        noNextId: 'leaf_other_config',
      },
      leaf_other_power: {
        type: 'leaf',
        id: 'leaf_other_power',
        cause: 'Câble secteur, bloc externe ou interrupteur défectueux',
        action: 'Tester le bloc d’alimentation au multimètre ou essayer un câble équivalent.',
        safetyWarning: 'Débrancher du secteur avant toute ouverture.',
        quickCheckId: 'chk_gen_safety',
        guideKeyword: 'power',
      },
      leaf_other_mech: {
        type: 'leaf',
        id: 'leaf_other_mech',
        cause: 'Blocage mécanique, poussière ou pièce usée',
        action: 'Nettoyer les rouleaux/guides, retirer les débris sans forcer les engrenages.',
        safetyWarning: 'Couper le courant avant d’approcher les parties mobiles.',
        quickCheckId: 'chk_gen_cables',
        guideKeyword: 'cleaning',
      },
      leaf_other_config: {
        type: 'leaf',
        id: 'leaf_other_config',
        cause: 'Câble de données, pilote ou réinitialisation nécessaire',
        action: 'Tester un autre câble USB/HDMI, vérifier les pilotes sur le poste du visiteur ou réinitialiser.',
        safetyWarning: 'Confirmer avec le participant avant toute remise à zéro.',
        quickCheckId: 'chk_gen_cables',
        guideKeyword: 'port',
      },
    },
  },

  // =========================================================================
  // 14. CHECKLIST GUIDÉE — Installer Linux / Réinstaller l'OS
  // =========================================================================
  {
    id: 'service_linux_reinstall',
    mode: 'checklist',
    title: 'Installer Linux / Réinstaller OS',
    keywords: ['linux', 'reinstaller', 'windows', 'macos', 'double boot', 'double demarrage', 'systeme libre'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      "OBLIGATOIRE : Confirmer avec le visiteur que toutes ses photos et documents sont sauvegardés avant toute modification de disque.",
    checklistGuideKeyword: 'linux',
    checklistSteps: [
      {
        id: 'step_linux_backup',
        title: '1. Confirmer la sauvegarde des fichiers personnels',
        detail: 'Vérifier sur clé USB ou disque externe que Documents, Photos et Bureau sont bien copiés.',
        safetyWarning: 'Ne jamais formater sans accord explicite du participant.',
      },
      {
        id: 'step_linux_bios',
        title: '2. Brancher le secteur et accéder au BIOS / UEFI',
        detail: 'Entrer au démarrage (F2, F12, Del ou Option) et noter si Windows/Linux est en mode UEFI.',
      },
      {
        id: 'step_linux_secureboot',
        title: '3. Adapter Secure Boot / Fast Boot si besoin',
        detail: 'Désactiver Fast Boot ; désactiver Secure Boot si la clé USB ou le pilote Wi-Fi l’exige.',
      },
      {
        id: 'step_linux_liveusb',
        title: '4. Tester d’abord en session Live USB',
        detail: 'Vérifier Wi-Fi, son, clavier, pavé tactile et luminosité avant de lancer l’installation.',
      },
      {
        id: 'step_linux_finish',
        title: '5. Installer, mettre à jour et présenter au visiteur',
        detail: 'Lancer les mises à jour système et montrer navigateur, bureautique et bouton éteindre.',
      },
    ],
  },

  // =========================================================================
  // 15. CHECKLIST GUIDÉE — Nettoyage logiciel & lenteur PC
  // =========================================================================
  {
    id: 'service_clean_tuneup',
    mode: 'checklist',
    title: 'Nettoyage logiciel & lenteur',
    keywords: ['lenteur', 'lent', 'nettoyage', 'virus', 'publicites', 'disque plein', 'mises a jour', 'optimisation'],
    categories: ['laptop', 'pc_tour'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      'Demander l’accord du participant avant de désinstaller un programme ou supprimer des fichiers.',
    checklistGuideKeyword: 'ssd',
    checklistSteps: [
      {
        id: 'step_clean_backup',
        title: '1. Vérifier que les fichiers importants sont à l’abri',
        detail: 'Confirmer avec le participant s’il dispose d’une sauvegarde récente.',
      },
      {
        id: 'step_clean_space_smart',
        title: '2. Contrôler espace disque (> 15 %) et santé SMART',
        detail: 'Un disque saturé ou un vieux HDD mécanique à 100 % explique la majorité des lenteurs.',
      },
      {
        id: 'step_clean_startup',
        title: '3. Alléger les programmes au démarrage',
        detail: 'Désactiver les lanceurs inutiles et repérer les antivirus redondants.',
      },
      {
        id: 'step_clean_browser',
        title: '4. Nettoyer extensions/publicités et analyse antivirus',
        detail: 'Retirer les extensions douteuses du navigateur et lancer Windows Defender / outil intégré.',
      },
      {
        id: 'step_clean_ssd_linux',
        title: '5. Évaluer mises à jour, SSD ou passage à Linux',
        detail: 'Si le PC reste très lent (HDD / 4 Go RAM), proposer un SSD ou une installation Linux.',
      },
    ],
  },

  // =========================================================================
  // 16. CHECKLIST GUIDÉE — Compte / Courriel / Données
  // =========================================================================
  {
    id: 'service_account_data',
    mode: 'checklist',
    title: 'Compte / Courriel / Données',
    keywords: ['compte', 'courriel', 'mot de passe', 'donnees', 'sauvegarder', 'transferer', 'apple id', 'google', 'photos'],
    categories: ['laptop', 'pc_tour', 'cellulaire', 'tablette', 'autre'],
    startNodeId: '',
    nodes: {},
    checklistSafetyBanner:
      'Confidentialité Loi 25 : toujours laisser le participant saisir lui-même ses mots de passe et ne jamais les noter.',
    checklistGuideKeyword: 'backup',
    checklistSteps: [
      {
        id: 'step_acct_privacy',
        title: '1. Vérifier l’accès au compte avec le participant',
        detail: 'Laisser le visiteur taper ses codes/mots de passe ou utiliser la récupération par SMS/courriel de secours.',
      },
      {
        id: 'step_acct_space',
        title: '2. Contrôler l’espace sur le support de destination',
        detail: 'Vérifier que la clé USB, le disque externe ou le nouvel appareil a assez d’espace libre.',
      },
      {
        id: 'step_acct_copy',
        title: '3. Copier (sans couper) les dossiers prioritaires',
        detail: 'Copier Photos, Documents, Bureau et favoris navigateur afin de garder l’original intact tant que tout n’est pas vérifié.',
      },
      {
        id: 'step_acct_verify',
        title: '4. Ouvrir 2-3 fichiers copiés pour confirmer',
        detail: 'Vérifier avec le visiteur que ses fichiers s’ouvrent bien sur le nouveau support avant de clôturer.',
      },
    ],
  },
];

export function resolveInitialNodeForTree(
  tree: DiagnosticDecisionTreeDef,
  ticket: RepairTicket
): { nodeId: string; skippedReason?: string } {
  if (tree.mode === 'checklist') {
    return { nodeId: '' };
  }

  const triage = ticket.extraData?.triage as TriageDetails | undefined;
  const symptomIds = Array.isArray(triage?.symptomIds)
    ? triage.symptomIds
    : Array.isArray(ticket.extraData?.symptoms)
      ? ticket.extraData.symptoms
      : [];
  const details = Array.isArray(triage?.symptomDetails) ? triage.symptomDetails : [];
  const normDetails = normalizeDiagnosticText(details.join(' '));
  const normSymptoms = normalizeDiagnosticText(symptomIds.join(' '));
  const normAll = normalizeDiagnosticText(`${normSymptoms} ${normDetails} ${ticket.initialDiagnosis || ''}`);

  if (tree.id === 'pc_display') {
    if (normDetails.includes('fissur')) {
      return { nodeId: 'leaf_cracked_panel', skippedReason: 'Dalle fissurée notée à l’accueil' };
    }
    if (normDetails.includes('totalement noir') || triage?.powerState === 'allume') {
      return { nodeId: 'q_ext_monitor', skippedReason: 'Écran noir noté à l’accueil' };
    }
  }

  if (tree.id === 'mobile_display_touch') {
    if (normDetails.includes('fissur')) {
      return { nodeId: 'leaf_mobile_cracked', skippedReason: 'Vitre fissurée notée à l’accueil' };
    }
    if (normDetails.includes('totalement noir')) {
      return { nodeId: 'q_mobile_vibrates', skippedReason: 'Écran noir noté à l’accueil' };
    }
  }

  if (tree.id === 'laptop_battery' && normDetails.includes('gonfl')) {
    return { nodeId: 'leaf_swollen_battery', skippedReason: 'Batterie gonflée signalée à l’accueil' };
  }

  if (tree.id === 'mobile_charge_battery' && normDetails.includes('gonfl')) {
    return { nodeId: 'leaf_mobile_swollen', skippedReason: 'Batterie gonflée signalée à l’accueil' };
  }

  if (tree.id === 'laptop_power') {
    if (normDetails.includes('aucune reaction')) {
      return { nodeId: 'q_other_outlet', skippedReason: 'Aucun voyant signalé à l’accueil' };
    }
    if (normDetails.includes('voyant allume')) {
      return { nodeId: 'q_fan_spin', skippedReason: 'Voyant déjà allumé noté à l’accueil' };
    }
  }

  if (tree.id === 'laptop_input_hinge') {
    if (normSymptoms.includes('charniere') || normDetails.includes('charniere') || normDetails.includes('boitier')) {
      return { nodeId: 'leaf_hinge_damage', skippedReason: 'Charnière / boîtier signalé à l’accueil' };
    }
    if (normDetails.includes('liquide') || triage?.liquidOrDrop) {
      return { nodeId: 'leaf_keyboard_liquid', skippedReason: 'Liquide ou chute signalé à l’accueil' };
    }
    if (normSymptoms.includes('clavier')) {
      return { nodeId: 'q_usb_keyboard', skippedReason: 'Symptôme clavier ciblé depuis l’accueil' };
    }
  }

  if (tree.id === 'mobile_slow_storage' && normAll.includes('stockage satur')) {
    return { nodeId: 'leaf_mobile_storage_full', skippedReason: 'Stockage saturé noté à l’accueil' };
  }

  if (tree.id === 'pc_overheat' && normDetails.includes('depoussierage')) {
    return { nodeId: 'leaf_dust_paste', skippedReason: 'Nettoyage préventif demandé à l’accueil' };
  }

  return { nodeId: tree.startNodeId };
}

export function getRecommendedTreesForTicket(ticket: RepairTicket): {
  trees: DiagnosticDecisionTreeDef[];
  recommendedTreeId: string;
} {
  const categoryTrees = DIAGNOSTIC_DECISION_TREES.filter((tree) =>
    tree.categories.includes(ticket.objectCategory)
  );
  const candidateTrees = categoryTrees.length > 0 ? categoryTrees : DIAGNOSTIC_DECISION_TREES;

  const triage = ticket.extraData?.triage as TriageDetails | undefined;
  const symptomsText = Array.isArray(triage?.symptomIds)
    ? triage.symptomIds.join(' ')
    : Array.isArray(ticket.extraData?.symptoms)
      ? ticket.extraData.symptoms.join(' ')
      : '';
  const detailsText = Array.isArray(triage?.symptomDetails) ? triage.symptomDetails.join(' ') : '';
  const triageText = normalizeDiagnosticText(`${symptomsText} ${detailsText} ${ticket.initialDiagnosis || ''}`);
  const objectText = normalizeDiagnosticText(ticket.objectName || '');

  const scored = candidateTrees
    .map((tree, idx) => {
      let score = 0;
      for (const kw of tree.keywords) {
        const normKw = normalizeDiagnosticText(kw);
        if (!normKw) continue;
        if (triageText.includes(normKw)) score += 4;
        if (objectText.includes(normKw)) score += 1;
      }
      if (triage?.powerState === 'ne_sallume_pas' && (tree.id === 'laptop_power' || tree.id === 'desktop_power')) {
        score += 3;
      }
      return { tree, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));

  return {
    trees: scored.map((s) => s.tree),
    recommendedTreeId: scored[0]?.tree.id || candidateTrees[0].id,
  };
}
