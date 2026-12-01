import {
  DONNEES,
  SECURITE_ESD,
  SECURITE_TOUR,
  VIS,
  cmd,
  type FicheSource
} from './helpers';

export const FICHES_PC_TOUR: FicheSource[] = [
  {
    id: 'tour-bloc-alimentation',
    titre: 'PC tour qui ne s’allume pas : tester et remplacer le bloc d’alimentation (ATX)',
    appareil: 'PC tour (bureau)',
    categories: ['pc_tour'],
    domaines: ['alimentation'],
    difficulte: 'Moyen',
    duree: '25 - 60 min',
    intro:
      'Aucun voyant, aucun ventilateur : avant de suspecter la carte mère, on vérifie le cordon secteur, l’interrupteur arrière, le bouton Power de façade et le bloc d’alimentation avec le test trombone et le multimètre.',
    outils: ['Testeur ATX ou trombone isolé', 'Multimètre', 'Tournevis PH2', 'Bloc ATX d’atelier'],
    pieces: ['Bloc d’alimentation ATX de puissance suffisante (attention aux formats Dell/HP propriétaires)'],
    recherche: 'desktop power supply replacement',
    motsCles: ['psu', 'atx', 'trombone', '24 broches', 'pwr sw', 'ne sallume pas', 'alimentation'],
    actionsSuggerees: ['Test chargeur / connectique'],
    pieceSuggerree: "Bloc d'alimentation / Chargeur",
    criteresArret: {
      repare: 'PC démarre franchement au bouton de façade avec tensions stables (+12 V, +5 V, +3,3 V).',
      pieceACommander: 'Bloc ATX standard (ou bloc propriétaire Dell/HP selon connecteur carte mère).',
      boutiqueInsertech: 'Blocs d’alimentation ATX reconditionnés et testés disponibles.',
      irreparable: 'Le bloc d’atelier coupe immédiatement par court-circuit sur la carte mère même avec tout débranché.'
    },
    etapes: [
      {
        titre: 'Vérifier prise, interrupteur I/O et bouton de façade',
        lignes: [
          'Contrôler l’interrupteur 0/I à l’arrière du bloc et tester avec un cordon secteur C13 connu sain.',
          '!Ne jamais ouvrir le boîtier métallique d’un bloc d’alimentation : les condensateurs haute tension restent dangereux même débranchés.',
          'Ouvrir le panneau latéral, repérer les 2 broches PWR_SW sur le panneau avant de la carte mère et faire un contact bref avec un tournevis : si le PC démarre, seul le bouton du boîtier est HS.'
        ]
      },
      {
        titre: 'Tester le bloc ATX hors carte mère (test trombone + multimètre)',
        lignes: [
          SECURITE_TOUR,
          'Débrancher tous les câbles du bloc (24 broches, CPU 4/8 broches, PCIe, SATA) pour protéger les composants.',
          'Relier le fil vert (PS_ON, broche 16) à un fil noir (COM) sur le connecteur 24 broches, puis brancher le secteur : le ventilateur doit tourner.',
          'Mesurer au multimètre les rails jaunes (+12 V), rouges (+5 V) et oranges (+3,3 V) par rapport à un fil noir.'
        ],
        detail:
          'Attention : certains blocs semi-passifs arrêtent leur ventilateur à faible charge, mais leurs tensions restent présentes au multimètre. Vérifier la tension plutôt que de se fier uniquement à la rotation du ventilateur.',
        diagramme: 'atx-24pin'
      },
      {
        titre: 'Remplacer le bloc en vérifiant tous les câbles',
        lignes: [
          'Ne JAMAIS réutiliser les câbles modulaires d’un autre bloc d’alimentation (brochages incompatibles entre marques !).',
          'Rebrancher 24 broches + CPU 4/8 broches (souvent oublié en haut à gauche) + PCIe GPU + SATA.',
          VIS
        ]
      }
    ]
  },
  {
    id: 'tour-bips-memoire',
    titre: 'PC tour qui bipe ou écran noir : configuration minimale, RAM et EZ-Debug',
    appareil: 'PC tour',
    categories: ['pc_tour'],
    domaines: ['alimentation', 'ecran'],
    difficulte: 'Facile',
    duree: '20 - 45 min',
    intro:
      'Les ventilateurs tournent mais l’écran reste noir : en réduisant le PC à sa configuration minimale (CPU + 1 barrette RAM + vidéo intégrée) et en lisant les LED/bips de la carte mère, on trouve le composant fautif en 15 minutes.',
    outils: ['Tournevis PH2', 'Gomme blanche / alcool > 90 %', 'Clé USB MemTest86'],
    pieces: ['Barrette RAM de test', 'Pile CR2032'],
    recherche: 'desktop no display troubleshooting',
    motsCles: ['bips', 'beep', 'ez debug', 'dram', 'vga', 'cpu', 'post', 'ecran noir', 'ram'],
    actionsSuggerees: ['Ajout / remplacement SSD ou RAM', 'Réinitialisation batterie / CMOS'],
    pieceSuggerree: 'Barrette mémoire RAM',
    criteresArret: {
      repare: 'Affichage BIOS/OS normal et barrettes RAM reconnues sans erreur.',
      pieceACommander: 'Barrette RAM DIMM compatible ou pile CR2032.',
      boutiqueInsertech: 'Test complet carte mère / CPU / RAM en atelier.',
      irreparable: 'Aucune réaction avec alimentation et RAM saines hors boîtier (carte mère ou CPU HS).'
    },
    etapes: [
      {
        titre: 'Lire les voyants de diagnostic (LED) ou les bips POST',
        lignes: [
          'Observer les 4 LED sur la carte mère (CPU, DRAM, VGA, BOOT) ou les clignotements du bouton Power (Dell ambre/blanc, HP rouge/blanc).',
          'Compter exactement les bips (ex. 1 long + 3 courts = vidéo sur AMI ; 3 bips courts = RAM sur Lenovo).'
        ],
        detail:
          'Sur Dell OptiPlex, un voyant orange fixe indique souvent une alimentation défaillante ; un clignotement 2-3 ou 2-4 indique la mémoire RAM ou une barrette mal enclenchée.'
      },
      {
        titre: 'Isoler en configuration minimale (hors disques et cartes PCIe)',
        lignes: [
          SECURITE_TOUR,
          SECURITE_ESD,
          'Débrancher les disques SATA/M.2 et retirer la carte graphique dédiée (si le CPU a une puce vidéo intégrée) ainsi que toutes les barrettes RAM sauf une.',
          'Nettoyer les contacts dorés de la RAM à la gomme blanche ou à l’alcool, puis réinsérer fermement jusqu’au clic des deux loquets.'
        ],
        diagramme: 'ddr-notches'
      },
      {
        titre: 'Réinitialiser le CMOS et remonter pas à pas',
        lignes: [
          'Retirer la pile CR2032 pendant 2 minutes (secteur débranché) puis la remettre.',
          'Démarrer avec 1 barrette : si l’image revient, éteindre, débrancher et ajouter les autres éléments un par un pour identifier le coupable.'
        ]
      }
    ]
  },
  {
    id: 'tour-pas-affichage',
    titre: 'Pas d’image sur PC tour : sortie vidéo, câbles PCIe et carte graphique',
    appareil: 'PC tour',
    categories: ['pc_tour'],
    domaines: ['ecran'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Dans plus de la moitié des PC tour « sans image », le câble écran est branché sur la carte mère au lieu de la carte graphique dédiée, ou l’écran est resté sur la mauvaise entrée Source/Input.',
    outils: ['Câble HDMI/DisplayPort de test', 'Écran de test', 'Tournevis PH2'],
    pieces: ['Câble vidéo', 'Carte graphique de test'],
    recherche: 'desktop graphics card replacement',
    motsCles: ['aucun signal', 'no signal', 'gpu', 'carte graphique', 'hdmi', 'displayport', 'vga'],
    actionsSuggerees: ['Test chargeur / connectique', 'Diagnostic partagé avec le visiteur'],
    pieceSuggerree: "Dalle d'écran / Câble vidéo",
    criteresArret: {
      repare: 'Image stable sur le moniteur à la résolution native.',
      pieceACommander: 'Câble HDMI/DP ou carte graphique de remplacement.',
      boutiqueInsertech: 'Cartes vidéo bureautiques testées disponibles en boutique.',
      irreparable: 'Port PCIe x16 arraché ou GPU dédié HS sur CPU sans puce graphique intégrée.'
    },
    etapes: [
      {
        titre: 'Vérifier le branchement écran et la sortie vidéo',
        lignes: [
          'Si une carte graphique dédiée est présente en bas à l’horizontale, brancher le câble écran DESSUS — jamais sur les ports verticaux de la carte mère.',
          'Forcer l’entrée vidéo sur le moniteur (bouton Input/Source) et tester un autre câble.'
        ]
      },
      {
        titre: 'Réinstaller la carte graphique et son alimentation PCIe',
        lignes: [
          SECURITE_TOUR,
          SECURITE_ESD,
          'Vérifier que les câbles d’alimentation PCIe (6 ou 8 broches) sont bien enclenchés sur le dessus/côté de la carte graphique.',
          'Dévisser l’équerre, pousser le loquet au bout du port PCIe x16, sortir la carte, souffler le connecteur et réinsérer jusqu’au clic.'
        ]
      },
      {
        titre: 'Tester sans la carte dédiée',
        lignes: [
          'Si le processeur possède une puce graphique intégrée (Intel non-F, AMD G), retirer la carte dédiée et brancher l’écran sur la carte mère pour confirmer que le PC démarre.'
        ]
      }
    ]
  },
  {
    id: 'tour-nettoyage',
    titre: 'PC tour bruyant ou qui chauffe : dépoussiérage, ventilateurs et pâte CPU',
    appareil: 'PC tour',
    categories: ['pc_tour'],
    domaines: ['surchauffe'],
    difficulte: 'Facile',
    duree: '25 - 45 min',
    intro:
      'Les filtres avant/dessous bouchés et les radiateurs colmatés étouffent le flux d’air. Un dépoussiérage complet et l’isolation du ventilateur bruyant règlent 80 % des tours bruyantes.',
    outils: ['Souffleur ou air sec', 'Pinceau antistatique', 'Tournevis PH2', 'Alcool > 90 %'],
    pieces: ['Ventilateur 80/92/120/140 mm (3 ou 4 broches PWM)', 'Pâte thermique'],
    recherche: 'desktop computer cleaning dust fan',
    motsCles: ['bruit', 'ventilateur', 'poussiere', 'ventirad', 'chauffe', 'tour'],
    actionsSuggerees: ['Nettoyage poussière interne', 'Remplacement pâte thermique'],
    pieceSuggerree: 'Pâte thermique / Ventilateur',
    criteresArret: {
      repare: 'Flux d’air libre, ventilateurs silencieux, CPU < 75 °C en charge.',
      pieceACommander: 'Ventilateur boîtier ou ventirad compatible avec le socket.',
      boutiqueInsertech: 'Ventilateurs standards récupérés/testés disponibles.',
      irreparable: 'Ventilateur soudé propriétaire introuvable (rare sur tour ATX).'
    },
    etapes: [
      {
        titre: 'Dépoussiérer en bloquant chaque hélice',
        lignes: [
          SECURITE_TOUR,
          SECURITE_ESD,
          '!Bloquer chaque pale de ventilateur avec le doigt avant de souffler pour éviter toute surtension ou casse de palier.',
          'Nettoyer filtres, radiateur CPU, ventilateurs GPU et grille d’alimentation par petites rafales.'
        ]
      },
      {
        titre: 'Identifier le ventilateur fautif au doigt',
        lignes: [
          'Démarrer panneau latéral ouvert en gardant les mains hors des pales coupantes.',
          'Freiner brièvement le moyeu central de chaque ventilateur boîtier 1 seconde pour repérer celui qui vibre ou grince.',
          'i:La lubrification dépannage ne tient que quelques semaines : remplacer un ventilateur qui grince.'
        ]
      },
      {
        titre: 'Changer la pâte thermique du processeur si > 85 °C',
        lignes: [
          SECURITE_TOUR,
          'Détacher le ventirad, nettoyer IHS CPU et base radiateur à l’alcool > 90 %.',
          'Déposer un pois au centre de l’IHS et revisser en croix.'
        ]
      }
    ]
  },
  {
    id: 'tour-ssd-ram',
    titre: 'Moderniser un PC tour : ajouter SSD SATA/NVMe et barrettes DIMM',
    appareil: 'PC tour',
    categories: ['pc_tour'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '30 - 60 min',
    intro:
      'Installer un SSD sur un vieux PC tour avec disque dur 3,5 po et doubler la RAM en Dual Channel donne une seconde vie immédiate pour un coût minimal.',
    outils: ['Tournevis PH2', 'Câble SATA données', 'Clé USB Rescuezilla / Linux / Windows'],
    pieces: ['SSD 2,5 po SATA (ou M.2 NVMe si la carte mère a un port)', 'Barrettes DDR3/DDR4 DIMM'],
    recherche: 'desktop SSD installation',
    motsCles: ['ssd', 'sata', 'nvme', 'm.2', 'dimm', 'dual channel', 'tour'],
    actionsSuggerees: ['Ajout / remplacement SSD ou RAM', 'Sauvegarde / transfert de données'],
    pieceSuggerree: 'Disque SSD / NVMe',
    criteresArret: {
      repare: 'SSD reconnu en SATA3/NVMe dans le BIOS, OS démarré et ancien HDD conservé en stockage ou retiré.',
      pieceACommander: 'SSD SATA 2,5 po + câble SATA (souvent absent dans le PC) + support 2,5→3,5 po.',
      boutiqueInsertech: 'SSD neufs/reconditionnés et câbles SATA disponibles.',
      irreparable: 'Carte mère trop ancienne (DDR2 / SATA 1 sans AHCI) peu pertinente pour Windows moderne (proposer Linux léger).'
    },
    etapes: [
      {
        titre: 'Vérifier les connecteurs disponibles dans la tour',
        lignes: [
          DONNEES,
          SECURITE_TOUR,
          'Repérer un port SATA libre et une prise d’alimentation SATA sur le faisceau PSU, ou un emplacement M.2 sur la carte mère.',
          'Pour la RAM DIMM, respecter les paires de couleur (Dual Channel, souvent slots A2 + B2).'
        ],
        diagramme: 'm2-keys'
      },
      {
        titre: 'Brancher le SSD et cloner ou installer l’OS',
        lignes: [
          'Fixer le SSD 2,5 po ou visser le M.2 (entretoise requise ! ne jamais plier la carte contre la carte mère).',
          '!Si l’ancien HDD reste branché en données après installation sur le SSD, vérifier l’ordre de démarrage BIOS et nettoyer l’ancien dossier Windows plus tard.'
        ]
      },
      {
        titre: 'Valider la vitesse et les températures',
        lignes: [
          'Vérifier dans le BIOS que le contrôleur SATA est en mode AHCI (pas IDE).',
          'Confirmer la détection complète du stockage et de la RAM.'
        ]
      }
    ]
  },
  {
    id: 'tour-cmos-bios',
    titre: 'Carte mère PC tour bloquée : réinitialisation CMOS, cavalier et BIOS',
    appareil: 'PC tour',
    categories: ['pc_tour'],
    domaines: ['alimentation', 'lenteur_os'],
    difficulte: 'Moyen',
    duree: '20 - 40 min',
    intro:
      'Après un mauvais réglage mémoire (XMP instable), un changement de GPU ou une coupure pendant démarrage, un Clear CMOS remet la carte mère dans un état propre.',
    outils: ['Tournevis PH2', 'Multimètre', 'Pile CR2032 neuve'],
    pieces: ['Pile CR2032'],
    recherche: 'clear CMOS desktop motherboard',
    motsCles: ['clear cmos', 'clr_cmos', 'jbat1', 'xmp', 'bios', 'uefi', 'secure boot'],
    actionsSuggerees: ['Réinitialisation batterie / CMOS'],
    pieceSuggerree: 'Autre pièce spécifique',
    criteresArret: {
      repare: 'POST réussi, réglages BIOS remis proprement (date, UEFI, ordre de démarrage).',
      pieceACommander: 'Pile CR2032 si < 2,8 V.',
      boutiqueInsertech: 'Diagnostic avancé carte mère en atelier.',
      irreparable: 'BIOS corrompu sur puce soudée sans bouton Flashback.'
    },
    etapes: [
      {
        titre: 'Couper le courant et vider les condensateurs',
        lignes: [
          SECURITE_TOUR,
          SECURITE_ESD,
          'Maintenir le bouton Power 15 secondes cordon débranché pour vider complètement l’alimentation de veille (5VSB).'
        ]
      },
      {
        titre: 'Effectuer le Clear CMOS proprement',
        lignes: [
          'Retirer la pile CR2032 pendant 2 minutes (sans outil métallique sur les contacts) OU court-circuiter 10 s les 2 broches `CLR_CMOS` / `JBAT1` indiquées sur la carte mère.',
          '!Ne jamais déplacer un cavalier CMOS alors que le PC est encore branché au secteur.'
        ]
      },
      {
        titre: 'Reconfigurer les options critiques au redémarrage',
        lignes: [
          'Régler date et heure.',
          'Si Windows ne démarre plus après reset CMOS : basculer `Boot Mode` entre `UEFI` et `CSM/Legacy` ou `SATA Mode` entre `AHCI` et `RAID/IRST`.'
        ]
      }
    ]
  }
];
