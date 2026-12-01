import { DONNEES, cmd, type FicheSource } from './helpers';

export const FICHES_MACOS: FicheSource[] = [
  {
    id: 'mac-lent',
    titre: 'Mac lent : stockage saturé, éléments d’ouverture et vieux disque mécanique',
    appareil: 'MacBook ou iMac',
    categories: ['laptop', 'pc_tour'],
    os: ['mac'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '20 - 45 min',
    intro:
      'Sur Mac, un disque plein à > 90 % ou des données système/instantanés Time Machine gonflés figent macOS. Sur les anciens MacBook/iMac avant 2013–2017 à disque dur mécanique, un SSD transforme la machine.',
    outils: ['Disque externe pour Time Machine', 'Tournevis Pentalobe / Torx T5 (si vieux Mac évolutif)'],
    pieces: ['SSD SATA 2,5 po ou adaptateur NVMe (anciens Mac Intel uniquement)'],
    recherche: 'MacBook slow fix SSD',
    motsCles: ['mac', 'macbook', 'imac', 'lent', 'stockage', 'donnees systeme', 'roue multicolore'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour', 'Sauvegarde / transfert de données'],
    pieceSuggerree: 'Disque SSD / NVMe',
    criteresArret: {
      repare: '> 15 % d’espace libre, charge CPU normale dans Moniteur d’activité.',
      pieceACommander: 'SSD SATA 2,5 po (MacBook Pro 2012 et avant / iMac) ou batterie si CPU bridé.',
      boutiqueInsertech: 'Ajout SSD ou optimisation complète en atelier.',
      irreparable: 'SSD et RAM soudés hors service sur carte mère.'
    },
    etapes: [
      {
        titre: 'Contrôler le stockage et l’espace libre réel',
        lignes: [
          DONNEES,
          'Vérifier Menu Pomme > À propos de ce Mac > Stockage (garder au moins 15–20 Go libres).',
          'i:Sur MacBook Intel, une batterie complètement morte ou absente bride parfois le CPU à 0,8 GHz (processus `kernel_task` élevé) : vérifier la santé batterie !'
        ],
        commandes: [
          cmd('mac-df-batt', 'mac', 'Espace disque et état batterie', 'df -h /System/Volumes/Data && pmset -g batt && system_profiler SPPowerDataType | grep -E "Cycle Count|Condition"', 'Vérifie l’espace libre réel APFS et si la batterie demande « Réparation recommandée ».', 'lecture')
        ]
      },
      {
        titre: 'Alléger démarrage et purger instantanés locaux',
        lignes: [
          'Réglages Système > Général > Ouverture : retirer les lanceurs inutiles (laisser uniquement ce que veut le participant).',
          '!Ne supprimer les anciennes sauvegardes iPhone dans Finder/iTunes ou gros fichiers qu’avec l’accord du participant.',
          'Ouvrir Moniteur d’activité > Processeur / Mémoire : vérifier si la pression mémoire est rouge.'
        ]
      },
      {
        titre: 'Vérifier si un passage SSD ou Linux est pertinent',
        lignes: [
          'Sur iMac / MacBook Pro à disque rotatif ou Fusion Drive vieillissant, un SSD 2,5 po redonne toute sa vitesse.',
          'Sur un Mac Intel abandonné par Apple, évoquer OpenCore Legacy Patcher ou Linux Mint en atelier.'
        ]
      }
    ]
  },
  {
    id: 'mac-recovery-demarrage',
    titre: 'Mac ne démarre plus : icônes d’erreur, Mode Récupération et S.O.S. APFS',
    appareil: 'MacBook ou iMac (Intel & Apple Silicon)',
    categories: ['laptop', 'pc_tour'],
    os: ['mac'],
    domaines: ['lenteur_os', 'alimentation'],
    difficulte: 'Moyen',
    duree: '25 - 60 min',
    intro:
      'Dossier avec point d’interrogation, sens interdit ou barre de progression bloquée : la procédure d’entrée en Récupération diffère totalement entre Mac Intel (`Cmd + R`) et puce Apple M1/M2/M3 (`Maintenir Power`).',
    outils: ['Câble USB-C / adaptateur Ethernet (si récupération Internet)', 'Disque externe sauvegarde'],
    pieces: ['Nappe SATA (classique MacBook Pro 2012) ou SSD'],
    recherche: 'Mac recovery mode disk utility',
    motsCles: ['mac recovery', 'dossier point interrogation', 'sens interdit', 'apfs', 'sos', 'cmd r', 'apple silicon'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'S.O.S. Utilitaire de disque réussi et macOS démarre normalement.',
      pieceACommander: 'Nappe disque SATA (fréquente sur MacBook Pro 13" 2012) ou SSD.',
      boutiqueInsertech: 'Sauvegarde APFS et réinstallation macOS en atelier.',
      irreparable: 'SSD soudé non détecté en Récupération ni en mode DFU.'
    },
    etapes: [
      {
        titre: 'Identifier l’icône et lancer le bon Mode Récupération',
        lignes: [
          'Mac **Intel** : allumer et maintenir aussitôt `Cmd + R` (ou `Option + Cmd + R` pour la récupération Internet).',
          'Mac **Apple Silicon (M1–M4)** : éteindre puis maintenir le bouton Power enfoncé jusqu’à « Chargement des options de démarrage ».',
          'i:Dossier avec `?` = aucun système/disque trouvé. Sens interdit = version macOS incompatible ou système endommagé.'
        ],
        detail:
          'Sur un MacBook Pro 13" mi-2012 (A1278), un dossier `?` est dans 80 % des cas la nappe SATA plate usée, et non le disque dur ! Tester le disque dans un boîtier USB le confirme immédiatement.'
      },
      {
        titre: 'Lancer S.O.S. (First Aid) dans Utilitaire de disque',
        lignes: [
          '!Ne JAMAIS cliquer « Effacer » tant que le participant n’a pas confirmé sa sauvegarde Time Machine/iCloud.',
          'Dans Utilitaire de disque > Présentation > Afficher tous les appareils.',
          'Lancer S.O.S. de bas en haut : Volume Données -> Conteneur APFS -> Disque physique.'
        ],
        commandes: [
          cmd('mac-diskutil-verif', 'mac', 'Lister et vérifier le conteneur APFS', 'diskutil list && diskutil verifyVolume /', 'Vérifie l’intégrité du système de fichiers sans effacer.', 'lecture')
        ]
      },
      {
        titre: 'Réinstaller macOS sans effacer (ou mode sans échec)',
        lignes: [
          'Si S.O.S. est vert mais que le Mac boucle : depuis Récupération, « Réinstaller macOS » conserve les fichiers et comptes utilisateurs.',
          'Tester aussi le démarrage en Mode sans échec (Intel : maintenir `Maj` ; Apple Silicon : maintenir Power puis sélectionner disque + `Maj`).'
        ]
      }
    ]
  },
  {
    id: 'mac-smc-nvram',
    titre: 'MacBook qui ne s’allume plus ou charge mal : SMC, NVRAM et capteur capot',
    appareil: 'MacBook / iMac',
    categories: ['laptop', 'pc_tour'],
    os: ['mac'],
    domaines: ['alimentation', 'batterie', 'surchauffe'],
    difficulte: 'Facile',
    duree: '15 - 30 min',
    intro:
      'Chargeur MagSafe éteint, ventilateur à fond dès le démarrage ou écran noir sur Mac Intel : une réinitialisation SMC (contrôleur gestion système) ou NVRAM débloque souvent la carte sans rien démonter.',
    outils: ['Chargeur MagSafe ou USB-C d’origine', 'Tournevis Pentalobe P5 (si ouverture nécessaire)'],
    pieces: ['Batterie ou carte I/O MagSafe'],
    recherche: 'MacBook SMC NVRAM reset',
    motsCles: ['smc', 'nvram', 'pram', 'magsafe', 'mac ne sallume pas', 'ventilateur mac'],
    actionsSuggerees: ['Réinitialisation batterie / CMOS', 'Test chargeur / connectique'],
    criteresArret: {
      repare: 'Voyant MagSafe/USB-C allumé, ventilateur régulé et démarrage franc.',
      pieceACommander: 'Chargeur Apple compatible ou batterie interne.',
      boutiqueInsertech: 'Diagnostic carte mère Mac en atelier.',
      irreparable: 'Court-circuit rail primaire carte mère (CD3215 / PPBUS_G3H) nécessitant microsoudure spécialisée.'
    },
    etapes: [
      {
        titre: 'Distinguer Mac Intel vs Mac puce Apple (M1–M4)',
        lignes: [
          'Mac **puce Apple Silicon** : il n’y a ni SMC ni NVRAM à réinitialiser ; éteindre complètement, débrancher le chargeur 30 secondes puis rebrancher.',
          'Mac **Intel** : appliquer la réinitialisation SMC puis NVRAM ci-dessous.'
        ]
      },
      {
        titre: 'Réinitialiser SMC et NVRAM (Mac Intel)',
        lignes: [
          'SMC (batterie non amovible) : éteindre, brancher le chargeur, maintenir `Maj (gauche) + Ctrl + Option + Power` pendant 10 s, relâcher, puis appuyer sur Power.',
          '!Sur Mac avec puce T2 (2018–2020), maintenir `Ctrl (gauche) + Option (gauche) + Maj (droite)` 7 s, puis ajouter `Power` 7 s de plus.',
          'NVRAM : allumer et maintenir aussitôt `Option + Cmd + P + R` pendant 20 secondes.'
        ],
        detail:
          'Si le clavier interne d’un MacBook est abîmé, le bouton Power (qui fait partie de la nappe clavier sur la plupart des modèles) peut empêcher tout démarrage : un technicien expérimenté peut tester les pads Power sur carte mère.'
      },
      {
        titre: 'Vérifier les ports USB-C / MagSafe',
        lignes: [
          'Tester chaque port USB-C des deux côtés du MacBook (un contrôleur USB-C HS d’un côté laisse parfois l’autre côté charger).',
          'Nettoyer la fiche MagSafe et ses broches dorées à ressort.'
        ]
      }
    ]
  },
  {
    id: 'mac-reinstallation-ancien',
    titre: 'Prolonger un vieux Mac : effacement propre, réinstallation ou Linux',
    appareil: 'MacBook / iMac ancien',
    categories: ['laptop', 'pc_tour'],
    os: ['mac', 'linux'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Moyen',
    duree: '45 - 90 min',
    intro:
      'Un Mac bloqué sur macOS High Sierra ou Catalina ne reçoit plus de mises à jour navigateur sécurisées. On vérifie s’il supporte un macOS plus récent, une réinstallation propre ou un passage à Linux.',
    outils: ['Clé USB installateur macOS ou Linux Mint', 'Disque externe sauvegarde'],
    pieces: ['SSD si disque mécanique'],
    recherche: 'Mac reinstall macOS USB',
    motsCles: ['vieux mac', 'reinstaller macos', 'safari obsolete', 'navigateur', 'linux sur mac'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Installation Linux'],
    criteresArret: {
      repare: 'Système à jour (macOS supporté avec Firefox ESR/Chromium ou Linux Mint fonctionnel).',
      pieceACommander: 'SSD pour modèles avant 2013.',
      boutiqueInsertech: 'Installation complète OCLP ou Linux en atelier.',
      irreparable: 'Carte mère HS ou verrouillage iCloud / Activation Lock du propriétaire précédent.'
    },
    etapes: [
      {
        titre: 'Vérifier le modèle exact et l’absence de verrouillage iCloud/MDM',
        lignes: [
          DONNEES,
          '!Vérifier avec le participant que « Localiser mon Mac » est désactivé et qu’il connaît son identifiant Apple avant toute réinitialisation.',
          'Relever le numéro de modèle (`A1466`, `MacBookPro11,1`) sous la coque ou dans Informations système.'
        ]
      },
      {
        titre: 'Solution rapide si macOS est encore utilisable',
        lignes: [
          'Si Safari ne charge plus les sites web à cause de certificats expirés (El Capitan / High Sierra), installer **Firefox** (branche ESR) qui embarque ses propres certificats.'
        ]
      },
      {
        titre: 'Réinstaller macOS ou installer Linux Mint',
        lignes: [
          'Pour réinstaller macOS hors-ligne depuis une clé USB, démarrer avec `Option` maintenu au gong.',
          'Si le Mac Intel est trop ancien pour recevoir des correctifs macOS, tester Linux Mint en Live USB (vérifier Wi-Fi Broadcom et webcam).'
        ]
      }
    ]
  },
  {
    id: 'mac-compte-filevault',
    titre: 'Mot de passe Mac oublié, FileVault ou compte Apple : déblocage légitime',
    appareil: 'MacBook / iMac',
    categories: ['laptop', 'pc_tour'],
    os: ['mac'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '20 - 40 min',
    intro:
      'Quand un participant ne parvient plus à ouvrir sa session Mac, l’assistant officiel en Mode Récupération permet de réinitialiser le mot de passe via son identifiant Apple ou sa clé de secours FileVault, sans perdre les données.',
    outils: ['Téléphone du participant (validation double facteur Apple)'],
    pieces: [],
    recherche: 'Mac forgot password reset FileVault',
    motsCles: ['mot de passe mac', 'filevault', 'apple id', 'session mac', 'resetpassword'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'Participant reconnecté à son compte macOS et trousseau vérifié.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Accompagnement réinitialisation complète si autorisé par le propriétaire.',
      irreparable: 'Verrouillage Activation Lock / Firmware sans identifiant Apple ni facture d’origine.'
    },
    etapes: [
      {
        titre: 'Vérifier clavier et option de réinitialisation sur l’écran de session',
        lignes: [
          'Contrôler la langue du clavier en haut à droite (Français PC vs Canadien CSA vs US).',
          'Cliquer sur le `?` dans le champ mot de passe ou saisir 3 fois un mauvais mot de passe pour afficher « Réinitialiser avec votre identifiant Apple ».'
        ]
      },
      {
        titre: 'Passer par le Mode Récupération (`resetpassword`)',
        lignes: [
          'Démarrer en Mode Récupération (`Cmd + R` sur Intel, maintenir Power sur puce Apple).',
          'Ouvrir Utilitaires > Terminal et lancer `resetpassword` pour ouvrir l’assistant officiel Apple.',
          '!Laisser le participant saisir lui-même son identifiant Apple et son code SMS/appareil de confiance.'
        ],
        commandes: [
          cmd('mac-resetpw', 'mac', 'Ouvrir assistant réinitialisation en Récupération', 'resetpassword', 'Lance l’outil officiel Apple depuis le Terminal du Mode Récupération.', 'modification')
        ]
      },
      {
        titre: 'Prévenir sur le trousseau d’accès',
        lignes: [
          'Avertir le participant qu’après réinitialisation, macOS créera parfois un nouveau trousseau de session (les mots de passe Safari non iCloud devront être ressaisis).'
        ]
      }
    ]
  }
];
