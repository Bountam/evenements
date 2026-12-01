import {
  DONNEES,
  SECURITE_ESD,
  SECURITE_PORTABLE,
  VIS,
  cmd,
  type FicheSource
} from './helpers';

export const FICHES_PORTABLES: FicheSource[] = [
  {
    id: 'portable-ssd',
    titre: 'Portable lent : remplacer le disque dur par un SSD (avec clonage)',
    appareil: 'Ordinateur portable (2,5 po SATA ou M.2)',
    categories: ['laptop'],
    domaines: ['lenteur_os'],
    difficulte: 'Moyen',
    duree: '45 - 90 min',
    intro:
      'Un disque mécanique à 5400 tr/min sature à 100 % sous Windows 10/11 et macOS récent. Le passage à un SSD multiplie la réactivité par 5 à 10 sans perdre les logiciels grâce au clonage.',
    outils: ['Tournevis PH0 et PH1', 'Spatule en plastique', 'Adaptateur USB vers SATA ou NVMe', 'Clé USB Rescuezilla / Clonezilla'],
    pieces: ['SSD SATA 2,5 po ou M.2 (clé M NVMe ou B+M SATA)', 'Vis M.2 si absente'],
    recherche: 'laptop hard drive replacement SSD',
    motsCles: ['hdd', 'disque dur', '100%', 'clonage', 'rescuezilla', 'm.2', 'nvme', 'sata'],
    actionsSuggerees: ['Ajout / remplacement SSD ou RAM', 'Sauvegarde / transfert de données'],
    pieceSuggerree: 'Disque SSD / NVMe',
    criteresArret: {
      repare: 'Le système démarre sur le SSD en moins de 25 s et la partition occupe tout l’espace.',
      pieceACommander: 'SSD compatible (vérifier SATA 2,5 po vs M.2 NVMe clé M vs M.2 SATA clé B+M).',
      boutiqueInsertech: 'Remplacement SSD + clonage ou réinstallation complète disponible en atelier.',
      irreparable: 'Contrôleur disque de carte mère HS (aucun disque détecté même en neuf) ou CPU soudé trop obsolète sans budget SSD.'
    },
    etapes: [
      {
        titre: 'Identifier le format exact du disque et la place occupée',
        lignes: [
          DONNEES,
          'Ouvrir Gestionnaire des tâches > Performance (ou sudo lsblk -d -o name,rota,tran sous Linux) pour confirmer HDD vs SSD.',
          'Vérifier la capacité réellement utilisée : on peut cloner vers un SSD plus petit seulement si les données tiennent après réduction de partition.'
        ],
        detail:
          'Piège fréquent : un emplacement M.2 d’ancien portable (2014–2017) accepte parfois uniquement du M.2 SATA (2 encoches B+M) et refuse un NVMe (1 encoche M), ou inversement.',
        diagramme: 'm2-keys',
        commandes: [
          cmd('ssd-win-phys', 'windows', 'Vérifier type de disque (PowerShell)', 'Get-PhysicalDisk | Select FriendlyName,MediaType,BusType,HealthStatus', 'Indique HDD vs SSD et SATA vs NVMe sans ouvrir le boîtier.', 'lecture'),
          cmd('ssd-lin-lsblk', 'linux', 'Lister disques et rotation', 'lsblk -d -o NAME,SIZE,ROTA,TRAN,MODEL', 'ROTA=1 confirme un disque dur mécanique ; ROTA=0 indique un SSD.', 'lecture')
        ]
      },
      {
        titre: 'Cloner l’ancien disque vers le SSD en USB',
        lignes: [
          'Brancher le SSD neuf sur l’adaptateur USB, démarrer sur la clé Rescuezilla et lancer « Cloner ».',
          '!Vérifier deux fois source et destination : le clonage efface irrémédiablement tout le disque cible.',
          'i:Si le disque d’origine a des secteurs instables, sauvegarder les documents avant le clonage ou privilégier une installation propre.'
        ],
        detail:
          'Si BitLocker est actif sur Windows, suspendre ou déverrouiller avant de cloner, sinon Windows demandera la clé de récupération au premier démarrage sur le SSD.'
      },
      {
        titre: 'Ouvrir et remplacer le disque en sécurité',
        lignes: [
          SECURITE_PORTABLE,
          SECURITE_ESD,
          'Retirer les vis du capot (attention aux vis sous patins caoutchouc), décliper doucement à la spatule.',
          VIS,
          'Insérer un M.2 à 30°, rabattre et visser sans forcer ; pour un 2,5 po, transférer les rails caoutchouc/métal.'
        ]
      },
      {
        titre: 'Valider le démarrage et les données',
        lignes: [
          'Rebrancher la batterie, allumer et entrer dans le BIOS/Boot Menu si besoin pour placer le SSD en tête.',
          'Étendre la partition système si du non alloué subsiste à la fin du SSD.',
          'Remettre l’ancien disque au participant ou l’effacer uniquement devant lui s’il le demande.'
        ]
      }
    ]
  },
  {
    id: 'portable-ram',
    titre: 'Ajouter ou remplacer la mémoire vive (RAM SO-DIMM) d’un portable',
    appareil: 'Ordinateur portable avec RAM non soudée',
    categories: ['laptop'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '15 - 30 min',
    intro:
      'Avec 4 Go de RAM, Windows 10/11 ou un navigateur moderne saturent et échangent sur le disque. Monter à 8 ou 16 Go règle souvent les blocages en 15 minutes si un emplacement SO-DIMM est libre.',
    outils: ['Tournevis PH0', 'Spatule plastique', 'Clé USB MemTest86 (optionnel)'],
    pieces: ['Barrette SO-DIMM compatible (DDR3 vs DDR3L 1,35 V, DDR4 ou DDR5)'],
    recherche: 'laptop RAM replacement',
    motsCles: ['memoire', 'ram', 'so-dimm', 'ddr3', 'ddr3l', 'ddr4', 'ddr5', 'bips'],
    actionsSuggerees: ['Ajout / remplacement SSD ou RAM'],
    pieceSuggerree: 'Barrette mémoire RAM',
    criteresArret: {
      repare: 'La capacité totale reconnue dans le BIOS et le système correspond aux barrettes installées, sans bip ni écran bleu.',
      pieceACommander: 'Barrette SO-DIMM de même génération et tension (ex. DDR4-2666 ou DDR3L 1,35 V).',
      boutiqueInsertech: 'Barrettes testées en atelier ou passage à Linux léger si la RAM est soudée à 4 Go.',
      irreparable: 'RAM soudée défectueuse sur carte mère (erreurs MemTest immédiates).'
    },
    etapes: [
      {
        titre: 'Vérifier le type exact, la tension et la limite max',
        lignes: [
          'Lire la génération, la vitesse et le nombre d’emplacements utilisés dans l’OS avant de démonter.',
          '!Sur beaucoup d’ultraportables (MacBook, Surface, IdeaPad fins), la RAM est soudée : ne pas ouvrir pour rien.',
          'i:DDR3 (1,5 V) et DDR3L (1,35 V) ont la même encoche : un portable Intel 4e/5e gén refuse souvent une barrette DDR3 1,5 V.'
        ],
        detail:
          'Certains portables mélangent 4 Go soudés + 1 emplacement libre. Éviter les barrettes XMP à haute tension sur portable : privilégier le profil JEDEC standard.',
        diagramme: 'ddr-notches',
        commandes: [
          cmd('ram-win-info', 'windows', 'Lire slots, capacité et tension RAM', 'wmic memorychip get Capacity,Speed,ConfiguredVoltage,PartNumber', 'Affiche chaque barrette installée et sa tension (1350 = DDR3L, 1200 = DDR4).', 'lecture'),
          cmd('ram-lin-dmi', 'linux', 'Lire spécifications RAM', 'sudo dmidecode -t memory | grep -E "Size:|Type:|Speed:|Configured Voltage"', 'Montre les emplacements libres et la tension supportée.', 'lecture')
        ]
      },
      {
        titre: 'Ouvrir et installer la barrette',
        lignes: [
          SECURITE_PORTABLE,
          SECURITE_ESD,
          'Écarter les deux clips métalliques latéraux pour libérer une barrette (elle se relève à 30°).',
          'Insérer la nouvelle barrette à 30° encoche alignée, appuyer fermement au fond puis rabattre jusqu’au clic.',
          'r:Ne jamais toucher les contacts dorés avec les doigts.'
        ]
      },
      {
        titre: 'Tester la stabilité',
        lignes: [
          'Rebrancher batterie et secteur. Le premier démarrage après changement de RAM peut prendre 30–45 s (entraînement mémoire).',
          'Si écran noir ou bips : réinsérer la barrette ou tester chaque barrette seule dans le premier emplacement.'
        ]
      }
    ]
  },
  {
    id: 'portable-prise-charge',
    titre: 'Portable qui ne charge plus : chargeur, prise DC ou port USB-C',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['alimentation', 'batterie'],
    difficulte: 'Moyen',
    duree: '20 - 60 min',
    intro:
      'Avant de conclure à une carte mère morte, on teste chaque maillon de la chaîne : prise murale, câble C5/C7, bloc chargeur au multimètre, prise DC-in ou port USB-C Power Delivery et reset EC.',
    outils: ['Multimètre', 'Chargeur de test compatible (45-65 W+)', 'Tournevis PH0/PH1', 'Spatule plastique', 'Cure-dent bois'],
    pieces: ['Chargeur de même tension (V) et puissance >= origine', 'Câble/prise DC-in du modèle'],
    recherche: 'laptop DC jack replacement',
    motsCles: ['dc jack', 'chargeur', 'usb-c', 'pd', 'voyant', 'multimetre', '19v', '20v', 'reset ec'],
    actionsSuggerees: ['Test chargeur / connectique', 'Réinitialisation batterie / CMOS'],
    pieceSuggerree: "Bloc d'alimentation / Chargeur",
    criteresArret: {
      repare: 'Voyant de charge allumé stable même en bougeant légèrement la fiche, et batterie en charge dans l’OS.',
      pieceACommander: 'Chargeur compatible (même tension V, puissance W >= origine) ou faisceau DC-in sur connecteur.',
      boutiqueInsertech: 'Chargeurs d’occasion testés en boutique ; microsoudure USB-C orientée vers l’atelier.',
      irreparable: 'Port USB-C soudé arraché avec pistes carte mère arrachées ou court-circuit sur rail 19 V.'
    },
    etapes: [
      {
        titre: 'Mesurer le chargeur au multimètre et tester un bloc sain',
        lignes: [
          'Lire la tension (souvent 19 V ou 20 V) et la puissance (W) sous le portable ou sur le bloc.',
          'Mesurer la tension à la fiche au multimètre DC : 0 V ou tension qui chute en bougeant le câble = fil coupé.',
          '!Ne jamais rafistoler un câble secteur 120 V ou un chargeur fendu au ruban adhésif.',
          'i:En USB-C, utiliser un chargeur Power Delivery >= 45 W (un bloc téléphone 15 W ne démarre pas la plupart des portables).'
        ],
        detail:
          'Piège Dell / HP : les fiches rondes Dell (3 broches) et HP ont une broche centrale d’identification (ID). Si cette broche est pliée ou cassée, le PC s’allume parfois mais refuse de charger la batterie.',
        diagramme: 'multimeter-rails'
      },
      {
        titre: 'Inspecter le port et faire un reset électrique (EC)',
        lignes: [
          'Éclairer le port : broche centrale tordue, poussière tassée ou plastique brûlé ? Nettoyer au cure-dent en bois (jamais métal).',
          'Bouger doucement la fiche : un voyant qui clignote indique une prise desserrée ou une soudure fissurée.',
          'Débrancher chargeur et batterie, maintenir Power 20 s (ou utiliser le trou Reset sous ThinkPad/Acer) puis tester secteur seul.'
        ],
        detail:
          'Sur Lenovo ThinkPad (T480, X280…), un minuscule trou d’épingle sous la coque permet un reset matériel de la batterie et du contrôleur EC en appuyant 10 s avec un trombone.'
      },
      {
        titre: 'Remplacer un faisceau DC-in ou orienter si soudé',
        lignes: [
          SECURITE_PORTABLE,
          'Suivre le câble de la prise DC jusqu’à la carte mère : s’il est branché sur connecteur, dévisser la patte de maintien et remplacer le faisceau.',
          'Si le port USB-C ou DC est directement soudé à la carte mère et arraché, ne pas forcer : orienter vers l’atelier pour microsoudure.'
        ]
      }
    ]
  },
  {
    id: 'portable-batterie-gonflee',
    titre: 'Batterie gonflée ou pavé tactile soulevé : mise en sécurité et retrait',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['batterie'],
    difficulte: 'Moyen',
    duree: '20 - 40 min',
    intro:
      'Une batterie lithium gonflée déforme la coque ou soulève le pavé tactile et peut s’enflammer si elle est percée. Le retrait sécuritaire permet souvent de continuer à utiliser le portable sur secteur.',
    outils: ['Spatules plastique uniquement', 'Tournevis PH0', 'Lunettes de protection', 'Bac d’isolement incombustible'],
    pieces: ['Batterie neuve du numéro de pièce exact (imprimé sur la batterie)'],
    recherche: 'laptop battery replacement swollen',
    motsCles: ['gonflee', 'swollen', 'pave', 'bombe', 'risque', 'incendie', 'lithium'],
    actionsSuggerees: ['Réinitialisation batterie / CMOS', 'Diagnostic partagé avec le visiteur'],
    pieceSuggerree: 'Batterie de remplacement',
    criteresArret: {
      repare: 'Batterie gonflée isolée en sécurité et PC fonctionnel sur secteur seul (ou batterie neuve posée).',
      pieceACommander: 'Batterie exacte selon le code pièce (ex. 01AV423, L17M3P52).',
      boutiqueInsertech: 'Orientation vers atelier si batterie fortement collée (ex. MacBook Retina).',
      irreparable: 'Batterie qui fume, chauffe ou siffle : évacuer immédiatement hors du local et arrêter l’intervention.'
    },
    etapes: [
      {
        titre: 'Mettre l’appareil en sécurité immédiate',
        lignes: [
          '!Ne jamais brancher, charger ni allumer un appareil dont la batterie est gonflée.',
          '!Ne pas percer, plier, chauffer ni presser la batterie. Porter des lunettes de protection.',
          'Expliquer au participant qu’un portable sans batterie reste 100 % fonctionnel sur secteur (sauf rares MacBook bridés).'
        ],
        detail:
          'Avant d’ouvrir, si la batterie était chargée et le PC éteint, ne pas appuyer sur la coque pour retirer les vis : maintenir doucement avec les doigts sur les bords du châssis.'
      },
      {
        titre: 'Ouvrir et débrancher la batterie sans comprimer',
        lignes: [
          'Retirer toutes les vis du capot ; laisser le capot se soulever naturellement sans appuyer sur la zone gonflée.',
          'Débrancher en premier le connecteur batterie sur la carte mère avec un outil en plastique.'
        ]
      },
      {
        titre: 'Extraire, isoler et recycler',
        lignes: [
          'Dévisser les pattes de fixation. Si la batterie est collée, injecter quelques gouttes d’alcool isopropylique > 90 % sous les bords et patienter 3 minutes.',
          '!Si la batterie chauffe, siffle ou dégage une odeur sucrée/chimique : sortir l’appareil dehors sur surface incombustible.',
          'Recouvrir les contacts de ruban isolant et déposer dans le bac de recyclage sécurisé (Appel à Recycler).'
        ]
      }
    ]
  },
  {
    id: 'portable-batterie-usure',
    titre: 'Batterie qui se décharge vite ou bloquée à 0 % : diagnostic d’usure',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['batterie'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Une autonomie tombée sous 30 minutes ou un PC qui s’éteint dès qu’on retire la prise vient d’une batterie usée (< 40 % de capacité) ou d’une limite logicielle de charge (Lenovo Vantage, Asus Battery Health).',
    outils: ['Chargeur d’origine ou test', 'Tournevis PH0', 'Spatule plastique'],
    pieces: ['Batterie du numéro de pièce exact'],
    recherche: 'laptop battery replacement',
    motsCles: ['autonomie', '0%', 'branche pas en charge', 'batteryreport', 'upower', 'calibration'],
    actionsSuggerees: ['Test chargeur / connectique', 'Réinitialisation batterie / CMOS'],
    pieceSuggerree: 'Batterie de remplacement',
    criteresArret: {
      repare: 'Seuil de charge désactivé ou batterie remplacée avec maintien sur batterie validé.',
      pieceACommander: 'Batterie neuve selon le numéro de pièce (P/N) exact.',
      boutiqueInsertech: 'Commande et pose de batterie en atelier.',
      irreparable: 'Circuit de charge carte mère HS (batterie neuve non détectée et non chargée).'
    },
    etapes: [
      {
        titre: 'Mesurer la santé réelle de la batterie dans le système',
        lignes: [
          'Générer le rapport batterie pour comparer la capacité de conception (Design Capacity) à la capacité pleine actuelle (Full Charge).',
          'Vérifier s’un utilitaire fabricant (Lenovo Vantage, Dell Power Manager, MyASUS) plafonne la charge à 60 % ou 80 %.'
        ],
        detail:
          'Sous 50 % de capacité résiduelle ou plus de 500 cycles, aucune calibration logicielle ne réparera les cellules usées : il faut remplacer la batterie.',
        commandes: [
          cmd('batt-win-rep', 'windows', 'Rapport batterie complet', 'powercfg /batteryreport /output C:\\battery.html && start C:\\battery.html', 'Génère un rapport détaillant cycles, capacité usine vs capacité actuelle.', 'lecture'),
          cmd('batt-lin-upower', 'linux', 'État et usure batterie', 'upower -i $(upower -e | grep BAT) | grep -E "state|energy-full|capacity|percentage"', 'Affiche le pourcentage de santé (capacity) et les Wh restants.', 'lecture')
        ]
      },
      {
        titre: 'Tester sur secteur sans batterie interne',
        lignes: [
          SECURITE_PORTABLE,
          '!Ne pas forcer sur les loquets fragiles des batteries internes.',
          'Débrancher la nappe batterie, refermer provisoirement et allumer sur secteur seul : si le PC redevient stable, la batterie était en court-circuit ou bloquée.'
        ]
      },
      {
        titre: 'Vérifier la référence exacte pour remplacement',
        lignes: [
          'Noter le code P/N et la tension (ex. 11,4 V ou 15,2 V) sur la batterie elle-même, pas seulement le nom du portable.',
          'Si le participant garde la batterie usée en attendant la neuve, rebrancher proprement ou laisser débranchée si elle coupe le PC.'
        ]
      }
    ]
  },
  {
    id: 'portable-pile-cmos',
    titre: 'Heure réinitialisée, boucle de démarrage ou erreur CMOS : pile CR2032',
    appareil: 'Portable ou PC tour',
    categories: ['laptop', 'pc_tour'],
    domaines: ['alimentation'],
    difficulte: 'Facile',
    duree: '15 - 30 min',
    intro:
      'Une pile CMOS vide sous 2,5 V provoque des erreurs « CMOS Checksum Bad », une horloge revenue en 2015 (bloquant HTTPS/Wi-Fi) et parfois une absence totale de démarrage ou d’affichage sur ThinkPad et PC de bureau.',
    outils: ['Multimètre', 'Tournevis PH0/PH1', 'Spatule plastique'],
    pieces: ['Pile CR2032 standard ou CR2032 gainée avec câble 2 broches'],
    recherche: 'CMOS battery replacement',
    motsCles: ['cmos', 'cr2032', 'heure', 'date', 'checksum', 'bios', 'rtc'],
    actionsSuggerees: ['Réinitialisation batterie / CMOS'],
    pieceSuggerree: 'Autre pièce spécifique',
    criteresArret: {
      repare: 'Tension pile >= 3,0 V, heure conservée après débranchement secteur 2 min et démarrage OK.',
      pieceACommander: 'Pile CR2032 avec connecteur spécifique si câblée (attention à la polarité rouge/noir).',
      boutiqueInsertech: 'Remplacement de pile câblée soudée ou modèle rare en atelier.',
      irreparable: 'Perte d’heure persistante avec pile 3,2 V neuve (puce RTC/PCH HS).'
    },
    etapes: [
      {
        titre: 'Confirmer le symptôme CMOS et mesurer la pile',
        lignes: [
          'Vérifier la date/heure dans le BIOS après débranchement complet : si elle se réinitialise, la pile est vide.',
          'Mesurer la CR2032 au multimètre : >= 2,8 V OK, < 2,5 V à remplacer.'
        ],
        diagramme: 'multimeter-rails'
      },
      {
        titre: 'Remplacer la pile sans court-circuit',
        lignes: [
          SECURITE_PORTABLE,
          '!Ne jamais utiliser de tournevis ou pince métallique pour extraire une pile bouton : risque de court-circuit sur le support.',
          'Sur portable, noter le sens du fil rouge (+) et noir (-) si la pile est reliée par un mini-connecteur.'
        ],
        detail:
          'Certains portables récents n’ont plus de pile CMOS dédiée : la batterie principale alimente l’horloge RTC. Si elle est morte, un reset EC complet peut être nécessaire.'
      },
      {
        titre: 'Reconfigurer date et mode de démarrage BIOS',
        lignes: [
          'Au premier démarrage après retrait de pile, l’appareil peut redémarrer 2 fois avant d’afficher.',
          'Entrer dans le BIOS, remettre date/heure exactes, vérifier UEFI vs Legacy et AHCI vs RAID/IRST, puis sauvegarder (F10).'
        ]
      }
    ]
  },
  {
    id: 'portable-charniere',
    titre: 'Charnière d’écran cassée, raide ou boîtier qui se soulève',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['ecran', 'clavier_ports'],
    difficulte: 'Difficile',
    duree: '45 - 90 min',
    intro:
      'Une charnière grippée finit par arracher les inserts filetés en laiton du plastique et menace de sectionner la nappe vidéo eDP ou les fils d’antenne Wi-Fi qui passent juste à côté.',
    outils: ['Tournevis PH0/PH1', 'Spatule plastique', 'Clé plate ou pince (pour desserrer écrou)', 'Colle époxy bi-composant'],
    pieces: ['Charnières gauche/droite', 'Capot arrière d’écran (back cover) si plastique éclaté'],
    recherche: 'laptop hinge replacement',
    motsCles: ['charniere', 'hinge', 'coque', 'insert', 'ecarte', 'craque'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    pieceSuggerree: "Dalle d'écran / Câble vidéo",
    criteresArret: {
      repare: 'Écran s’ouvre et ferme à une main sans écarter le cadre ni pincer la nappe.',
      pieceACommander: 'Capot arrière d’écran + jeu de charnières exactes du modèle.',
      boutiqueInsertech: 'Réparation mécanique ou collage époxy structurel long séchage (24 h) en atelier.',
      irreparable: 'Châssis complet pulvérisé + dalle cassée dont le coût dépasse la valeur de l’appareil.'
    },
    etapes: [
      {
        titre: 'Sécuriser immédiatement avant de briser la dalle',
        lignes: [
          '!Ne plus ouvrir ni fermer l’écran en force : une charnière arrachée fait levier directement sur le coin inférieur de la dalle LCD.',
          'Observer si le cadre plastique se décolle ou si les fils d’antenne/nappe eDP sont tendus.'
        ]
      },
      {
        titre: 'Démonter le cadre et accéder aux charnières',
        lignes: [
          SECURITE_PORTABLE,
          'Retirer le capot inférieur pour dévisser la base des charnières si elles sont bloquées en position fermée.',
          'Décliper délicatement le cadre d’écran (bezel) en partant du bord bas avec une spatule plastique.',
          VIS
        ],
        detail:
          'Sur de nombreux HP Pavilion et Dell Inspiron, les charnières deviennent trop serrées avec l’âge. Desserrer d’1/4 à 1/2 tour l’écrou à friction sur l’axe de la charnière évite que la réparation casse à nouveau.'
      },
      {
        titre: 'Consolider ou planifier le remplacement',
        lignes: [
          'Si le collage époxy est retenu en atelier : dégraisser à l’alcool, replacer les inserts en laiton bien droits, laisser durcir hors tension.',
          'Avant de remonter, vérifier le cheminement de la nappe eDP et des fils d’antenne loin des pas de vis.'
        ]
      }
    ]
  },
  {
    id: 'portable-clavier',
    titre: 'Clavier ou pavé tactile : liquide renversé, touches mortes ou nappe ZIF',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['clavier_ports'],
    difficulte: 'Moyen',
    duree: '30 - 90 min',
    intro:
      'Après un liquide renversé, couper le courant et nettoyer l’oxydation prime sur tout test. Sans liquide, un clavier USB externe permet en 10 secondes d’isoler un souci de nappe ZIF, d’accessibilité logicielle ou de clavier HS.',
    outils: ['Clavier & souris USB de test', 'Alcool isopropylique > 90 %', 'Brosse antistatique', 'Spatule plastique', 'Tournevis PH0'],
    pieces: ['Clavier exact (disposition CA-FR / US selon besoin)', 'Pavé tactile'],
    recherche: 'laptop keyboard replacement',
    motsCles: ['clavier', 'touche', 'pave', 'trackpad', 'liquide', 'cafe', 'eau', 'zif'],
    actionsSuggerees: ['Test chargeur / connectique', 'Diagnostic partagé avec le visiteur'],
    pieceSuggerree: 'Clavier / Pavé tactile',
    criteresArret: {
      repare: 'Toutes les touches et le pavé tactile répondent normalement après test ou réinsertion de nappe.',
      pieceACommander: 'Clavier (ou ensemble repose-mains/palmrest si clavier riveté en plastique).',
      boutiqueInsertech: 'Nettoyage complet carte mère à l’IPA ou remplacement de palmrest en atelier.',
      irreparable: 'Oxydation sévère sous puce EC/super-I/O ou court-circuit généralisé suite à liquide sucré.'
    },
    etapes: [
      {
        titre: 'En cas de liquide : mise en sécurité immédiate',
        lignes: [
          '!Ne jamais allumer ni brancher « pour voir si ça marche » : l’électrolyse détruit les pistes en quelques minutes.',
          'Éteindre de force, retourner le portable ouvert en V inversé, ouvrir le capot et débrancher la batterie.',
          'Inspecter la carte mère et nettoyer toute trace collante ou verte/blanche à l’alcool isopropylique > 90 %. Laisser sécher 24 h.'
        ],
        detail:
          'Le riz ne absorbe pas l’humidité interne et dépose de l’amidon dans les ports : toujours privilégier l’ouverture, le nettoyage IPA et le séchage à l’air.'
      },
      {
        titre: 'Isoler matériel vs logiciel en 1 minute',
        lignes: [
          'Brancher un clavier USB externe : s’il fonctionne, le système est sain.',
          'Vérifier les touches filtres Windows (Maintenir Maj droite 8 s), Verr Num (Fn+NumLock) ou la touche de désactivation du pavé tactile (Fn+F6/F9 ou double-tap coin haut gauche du pavé).'
        ],
        commandes: [
          cmd('kb-lin-xinput', 'linux', 'Vérifier détection clavier / touchpad', 'xinput list || libinput list-devices | grep -E "Device:|Kernel:"', 'Confirme si le pavé/clavier interne est détecté par le noyau.', 'lecture')
        ]
      },
      {
        titre: 'Inspecter les nappes ZIF et déterminer le type de montage',
        lignes: [
          SECURITE_PORTABLE,
          'Déverrouiller délicatement le loquet ZIF du clavier/pavé, nettoyer les contacts dorés à l’alcool et réinsérer bien droit.',
          'i:Clavier clipsé par le haut = remplaçable seul. Clavier thermosoudé (rivets plastique) = commander le repose-mains complet.'
        ],
        diagramme: 'zif-edp'
      }
    ]
  },
  {
    id: 'portable-surchauffe',
    titre: 'Surchauffe, ventilateur bruyant ou coupure : dépoussiérage & pâte thermique',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['surchauffe'],
    difficulte: 'Moyen',
    duree: '35 - 70 min',
    intro:
      'Un tapis de poussière entre le ventilateur et les ailettes en cuivre bloque l’air chaud ; après 4 ans, la pâte thermique sèche aussi et fait grimper le processeur à 95–100 °C avec bridage (thermal throttling) ou arrêt brutal.',
    outils: ['Tournevis PH0/PH1', 'Pinceau antistatique', 'Air sec / souffleur', 'Alcool isopropylique > 90 %', 'Chiffon non pelucheux'],
    pieces: ['Pâte thermique non conductrice', 'Ventilateur de remplacement si roulement grippé'],
    recherche: 'laptop thermal paste replacement',
    motsCles: ['surchauffe', 'chauffe', 'ventilateur', 'bruit', 'poussiere', 'pate thermique', 'throttling', '100c'],
    actionsSuggerees: ['Nettoyage poussière interne', 'Remplacement pâte thermique'],
    pieceSuggerree: 'Pâte thermique / Ventilateur',
    criteresArret: {
      repare: 'Température CPU revenue sous 55 °C au repos et < 85 °C en charge, ventilateur silencieux.',
      pieceACommander: 'Ventilateur exact du modèle si pales cassées ou grincement mécanique persistant.',
      boutiqueInsertech: 'Remplacement caloduc/ventilateur ou pads thermiques VRM spécifiques.',
      irreparable: 'Ventilateur bloqué introuvable sur machine très ancienne et carte mère dégradée par la chaleur.'
    },
    etapes: [
      {
        titre: 'Mesurer les températures et écouter le ventilateur',
        lignes: [
          'Relever la température CPU avant démontage et écouter si le ventilateur souffle fort (air bouché) ou grince (roulement HS).',
          'Si le ventilateur ne tourne plus du tout au démarrage ou fait un bruit de raclement, prévoir son remplacement.'
        ],
        commandes: [
          cmd('therm-lin-sens', 'linux', 'Lire températures et vitesse ventilateur', 'sensors', 'Affiche les sondes CPU (Package / Core) et RPM si exposés.', 'lecture'),
          cmd('therm-win-acpi', 'windows', 'Lire sonde thermique ACPI (Admin)', 'Get-CimInstance MSAcpi_ThermalZoneTemperature -Namespace root/wmi | ForEach-Object { [math]::Round($_.CurrentTemperature/10 - 273.15, 1) }', 'Donne la température en °C si exposée par le BIOS (sinon utiliser HWiNFO/CoreTemp).', 'lecture')
        ]
      },
      {
        titre: 'Dépoussiérer sans générer de surtension',
        lignes: [
          SECURITE_PORTABLE,
          '!BLOQUER les pales du ventilateur avec le doigt avant de souffler l’air comprimé : un ventilateur qui tourne en génératrice peut endommager la carte mère.',
          'Démonter le ventilateur si possible pour retirer le « feutre » de poussière collé contre les ailettes du radiateur.'
        ]
      },
      {
        titre: 'Renouveler la pâte thermique (si radiateur déposé)',
        lignes: [
          'Dévisser le dissipateur dans l’ordre inverse des numéros gravés (4-3-2-1).',
          'Nettoyer l’ancienne pâte sèche sur la puce et le cuivre à l’alcool > 90 %.',
          '!Ne jamais remplacer un pad thermique épais (sur puces mémoire/VRM) par de la pâte thermique.',
          'Déposer un mince grain de riz sur la puce rectangulaire nue et revisser en croix (1-2-3-4).'
        ],
        detail:
          'Contrairement aux processeurs PC tour couverts d’un IHS métallique, les CPU/GPU de portables ont une puce en silicium nue : toute la surface du silicium doit être recouverte d’une fine couche uniforme.'
      }
    ]
  },
  {
    id: 'portable-wifi-carte',
    titre: 'Wi-Fi absent ou signal très faible : commutateur, carte M.2 et antennes',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['wifi'],
    difficulte: 'Moyen',
    duree: '20 - 50 min',
    intro:
      'Si la carte Wi-Fi n’apparaît plus dans l’OS ou capte uniquement collée au routeur, le coupable est souvent un raccourci matériel (Fn / interrupteur), un câble d’antenne U.FL déclipsé ou une carte M.2 défaillante.',
    outils: ['Clé Wi-Fi USB de test', 'Tournevis PH0', 'Pince à épiler', 'Spatule plastique'],
    pieces: ['Carte Wi-Fi M.2 2230 (attention aux listes blanches BIOS sur vieux Lenovo/HP)'],
    recherche: 'laptop wifi card replacement',
    motsCles: ['wifi', 'antenne', 'rfkill', 'mode avion', 'bluetooth', 'm.2', 'whitelist'],
    actionsSuggerees: ['Test chargeur / connectique', 'Nettoyage logiciels / mises à jour'],
    pieceSuggerree: 'Autre pièce spécifique',
    criteresArret: {
      repare: 'Wi-Fi détecte plusieurs réseaux avec signal fort à distance normale.',
      pieceACommander: 'Carte Wi-Fi M.2 compatible (ex. Intel AX200/AC8265) ou dongle USB Wi-Fi.',
      boutiqueInsertech: 'Adaptateur USB Wi-Fi plug-and-play disponible en boutique.',
      irreparable: 'Aucune carte M.2 reconnue et ports USB tous HS (contrôleur PCIe/PCH défaillant).'
    },
    etapes: [
      {
        titre: 'Écarter le blocage matériel et logiciel',
        lignes: [
          'Vérifier la touche Fn + Wi-Fi/Avion, un interrupteur latéral physique ou l’activation Wireless dans le BIOS.',
          'Tester avec une clé Wi-Fi USB : si elle fonctionne, le système et le routeur sont bons et la panne vise la carte interne.'
        ],
        commandes: [
          cmd('wifi-lin-rfkill', 'linux', 'Vérifier blocage matériel/logiciel', 'rfkill list && lspci -nnk | grep -iA3 -E "network|wireless"', 'Montre Hard blocked (bouton/BIOS) vs Soft blocked et le pilote actif.', 'lecture'),
          cmd('wifi-win-dev', 'windows', 'État des cartes réseau Wi-Fi', 'Get-NetAdapter | Select Name,InterfaceDescription,Status,LinkSpeed', 'Permet de voir si la carte Wi-Fi interne existe encore pour Windows.', 'lecture')
        ]
      },
      {
        titre: 'Inspecter la carte M.2 et les deux connecteurs d’antenne',
        lignes: [
          SECURITE_PORTABLE,
          'Repérer la carte Wi-Fi M.2 2230 et ses deux fils fins (noir/MAIN et blanc ou gris/AUX).',
          '!Les micro-connecteurs U.FL/MHF4 s’arrachent facilement : les soulever verticalement, jamais en tirant sur le fil, et les reclipser bien à plat jusqu’au déclic.'
        ],
        detail:
          'Les portables Intel récents utilisent parfois des cartes CNVio / CNVio2 (ex. AX201, AC9560) qui ne sont pas interchangeables avec une carte PCIe classique (AX200, AC8265).'
      },
      {
        titre: 'Nettoyer le connecteur M.2, tester une autre carte ou proposer un dongle USB',
        lignes: [
          'Retirer la carte M.2, nettoyer ses contacts dorés à l’alcool isopropylique puis la réinsérer complètement avant de visser.',
          'i:Certains anciens Lenovo ThinkPad et HP refusent une carte Wi-Fi non présente dans la liste blanche BIOS (erreur 1802 / 702) : utiliser alors un micro-adaptateur USB Wi-Fi.'
        ]
      }
    ]
  },
  {
    id: 'portable-retroeclairage',
    titre: 'Écran noir ou très sombre : test HDMI, lampe de poche et nappe eDP',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['ecran'],
    difficulte: 'Moyen',
    duree: '20 - 60 min',
    intro:
      'Quand le portable s’allume (ventilateur, voyants, son) sans image interne, 2 tests sans outil (écran HDMI externe + lampe de poche sur la dalle) permettent d’isoler en 2 minutes GPU, rétroéclairage, nappe eDP ou dalle LCD.',
    outils: ['Câble HDMI + écran externe', 'Lampe de poche', 'Tournevis PH0', 'Spatule plastique'],
    pieces: ['Dalle LCD (référence imprimée au dos)', 'Nappe vidéo eDP/LVDS'],
    recherche: 'laptop screen replacement',
    motsCles: ['ecran noir', 'hdmi', 'retroeclairage', 'backlight', 'edp', 'lvds', 'dalle', 'scintille'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    pieceSuggerree: "Dalle d'écran / Câble vidéo",
    criteresArret: {
      repare: 'Image nette et rétroéclairage stable à tous les angles d’ouverture de la charnière.',
      pieceACommander: 'Dalle exacte (référence au dos : nombre de broches 30/40, résolution, fixations) ou nappe eDP.',
      boutiqueInsertech: 'Remplacement de dalle ou usage fixe sur moniteur externe.',
      irreparable: 'Fusible rétroéclairage grillé sur carte mère ou GPU HS (aucune image sur HDMI ni en interne après test RAM).'
    },
    etapes: [
      {
        titre: 'Isoler GPU vs dalle interne sans rien démonter',
        lignes: [
          'Brancher un moniteur externe HDMI/USB-C (forcer bascule avec Win + P puis Entrée si besoin).',
          'Éclairer l’écran du portable de biais avec une lampe de poche : une image très faible confirme que la dalle fonctionne mais que le rétroéclairage est éteint.',
          'i:Retirer tout aimant (bracelet magnétique, téléphone) posé près du repose-mains : il déclenche le capteur de capot fermé.'
        ],
        detail:
          'Si ni l’écran interne ni l’écran externe n’affichent rien mais que les ventilateurs tournent, basculer sur le diagnostic RAM / pile CMOS avant d’incriminer l’écran.'
      },
      {
        titre: 'Contrôler et réinsérer la nappe eDP hors tension',
        lignes: [
          SECURITE_PORTABLE,
          '!IMPÉRATIF : toujours débrancher la batterie avant de toucher au connecteur eDP/LVDS sous peine de griller le fusible rétroéclairage sur la carte mère.',
          'Ouvrir/fermer lentement l’écran lors du test : si l’image clignote selon l’angle, la nappe est cisaillée dans la charnière.'
        ],
        diagramme: 'zif-edp'
      },
      {
        titre: 'Relever la référence exacte si la dalle est HS',
        lignes: [
          'Retirer le cadre plastique, dévisser la dalle et la basculer doucement vers l’avant sur le clavier protégé d’un chiffon.',
          'Lire l’étiquette constructeur au dos (ex. B156HAN02.1, N140HCA-EAB) pour commander une dalle 100 % compatible.'
        ]
      }
    ]
  },
  {
    id: 'portable-ports-audio',
    titre: 'Ports USB, HDMI ou prise audio qui ne fonctionnent plus',
    appareil: 'Ordinateur portable',
    categories: ['laptop'],
    domaines: ['clavier_ports'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Un port USB ou jack audio inactif peut venir d’un débris tassé, d’une languette plastique brisée en court-circuit, d’un port désactivé dans le BIOS ou d’un périphérique audio par défaut mal sélectionné.',
    outils: ['Lampe de poche', 'Clé USB et casque de test', 'Cure-dent bois', 'Alcool isopropylique > 90 %'],
    pieces: ['Carte fille USB/audio (I/O board) ou adaptateur USB externe'],
    recherche: 'laptop usb port replacement',
    motsCles: ['usb', 'hdmi', 'audio', 'jack', 'casque', 'son', 'micro', 'port'],
    actionsSuggerees: ['Test chargeur / connectique', 'Nettoyage logiciels / mises à jour'],
    pieceSuggerree: 'Autre pièce spécifique',
    criteresArret: {
      repare: 'Le port reconnaît clé USB / casque / écran HDMI de manière fiable.',
      pieceACommander: 'Carte fille I/O si le port est déporté sur nappe.',
      boutiqueInsertech: 'Hub USB ou carte son USB externe à faible coût.',
      irreparable: 'Port soudé avec broches tordues en court-circuit (isoler au ruban kapton si le reste du PC fonctionne).'
    },
    etapes: [
      {
        titre: 'Inspecter physiquement les broches à la lampe',
        lignes: [
          '!Si la languette centrale d’un port USB-A est cassée et que les broches métalliques touchent le châssis, le PC peut refuser de démarrer par protection surintensité.',
          'Éclairer le port et retirer toute peluche avec un cure-dent en bois (appareil éteint).'
        ]
      },
      {
        titre: 'Isoler matériel vs pilote ou sortie par défaut',
        lignes: [
          'Tester sur un autre port et vérifier en session Live Linux si le port réagit (confirme si c’est logiciel sous Windows).',
          'Pour le son/micro : vérifier que le périphérique Bluetooth n’est pas encore connecté ou que la confidentialité micro Windows est activée.'
        ],
        commandes: [
          cmd('port-lin-usb', 'linux', 'Surveiller branchement USB en direct', 'dmesg -w | grep -iE "usb|xhci|over-current"', 'Affiche immédiatement si le port détecte quelque chose ou signale une surtension.', 'lecture'),
          cmd('port-win-pnp', 'windows', 'Lister périphériques en erreur', 'Get-PnpDevice -Status Error | Select Class,FriendlyName,InstanceId', 'Liste les contrôleurs USB/Audio/HDMI en erreur de pilote.', 'lecture')
        ]
      },
      {
        titre: 'Solution pragmatique d’atelier',
        lignes: [
          'Si un port USB interne est mort mais d’autres fonctionnent : proposer un mini hub USB.',
          'Si la prise jack est cassée : proposer une carte son USB-A/USB-C ou le Bluetooth.'
        ]
      }
    ]
  }
];
