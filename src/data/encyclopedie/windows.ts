import { DONNEES, cmd, type FicheSource } from './helpers';

export const FICHES_WINDOWS: FicheSource[] = [
  {
    id: 'win-winre-demarrage',
    titre: 'Windows ne démarre plus : WinRE, bootrec, bcdboot et réparation UEFI',
    appareil: 'PC ou portable Windows 10/11',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Moyen',
    duree: '25 - 60 min',
    intro:
      '« INACCESSIBLE_BOOT_DEVICE », « Boot Configuration Data missing (0xc000000e) » ou réparation automatique en boucle : dans 70 % des cas, le chargeur EFI/BCD se répare en 5 minutes depuis WinRE ou une clé USB Windows sans perdre de fichiers.',
    outils: ['Clé USB installation Windows 10/11', 'Clé Live Linux pour sauvegarde préalable'],
    pieces: ['SSD si disque SMART défaillant'],
    recherche: 'Windows boot repair bcdboot',
    motsCles: ['winre', 'bcdboot', 'bootrec', '0xc000000e', '0xc000000f', 'bcd', 'efi', 'demarrage', 'boucle'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Windows démarre directement sur le bureau et les fichiers du participant sont intacts.',
      pieceACommander: 'SSD neuf si SMART signale des secteurs défectueux.',
      boutiqueInsertech: 'Sauvegarde + réinstallation propre en atelier.',
      irreparable: 'Partition NTFS détruite et disque non détecté dans diskpart.'
    },
    etapes: [
      {
        titre: 'Vérifier l’état du disque et la sauvegarde avant toute écriture',
        lignes: [
          DONNEES,
          '!Si le disque disparaît par intermittence ou claque, sauver les données en Live Linux AVANT de lancer bootrec ou chkdsk.',
          'Forcer WinRE en interrompant 3 fois le démarrage au logo Windows, ou démarrer sur la clé USB Windows > Réparer l’ordinateur > Dépannage > Invite de commandes.'
        ],
        detail:
          'Piège fréquent : après une réinitialisation BIOS, Dell/HP/Asus passent parfois le contrôleur SATA de RAID (IRST) à AHCI (ou l’inverse), ce qui déclenche un écran bleu immédiat 0x0000007B. Tester le réglage BIOS avant de toucher au BCD !'
      },
      {
        titre: 'Identifier les lettres de volume (Windows et partition EFI)',
        lignes: [
          'En WinRE, la lettre du disque système n’est pas toujours C: ! Toujours vérifier avec diskpart.',
          'Repérer le volume NTFS contenant Windows (souvent C: ou D:) et le volume FAT32 de 100–300 Mo (partition EFI).'
        ],
        commandes: [
          cmd('winre-diskpart', 'windows', 'Lister disques et volumes en WinRE', 'diskpart\nlist disk\nlist vol\nexit', 'Repère la lettre du volume Windows et le numéro du volume EFI (FAT32 ~100 Mo).', 'lecture')
        ]
      },
      {
        titre: 'Reconstruire le démarrage UEFI (bcdboot) ou MBR (bootrec)',
        lignes: [
          'En mode UEFI (majorité des PC depuis 2013) : assigner une lettre temporaire (ex. S:) au volume EFI dans diskpart, puis lancer bcdboot.',
          'En mode Legacy/MBR uniquement : utiliser bootrec /fixmbr puis /rebuildbcd.'
        ],
        detail:
          'Si `bootrec /fixboot` répond « Accès refusé » sur un PC UEFI, c’est normal : ne pas insister avec bootrec, utiliser `bcdboot C:\\Windows /s S: /f UEFI` qui recrée tout proprement.',
        commandes: [
          cmd('winre-bcdboot', 'windows', 'Recréer le chargeur UEFI (adapter C: et S:)', 'bcdboot C:\\Windows /s S: /f UEFI /l fr-fr', 'Reconstruit la partition EFI proprement sans toucher aux données.', 'modification'),
          cmd('winre-bootrec', 'windows', 'Réparer secteur MBR (PC Legacy avant 2013)', 'bootrec /fixmbr && bootrec /scanos && bootrec /rebuildbcd', 'À utiliser uniquement sur table de partition MBR (non UEFI).', 'modification')
        ]
      }
    ]
  },
  {
    id: 'win-bsod',
    titre: 'Écran bleu Windows (BSOD) : décoder le code STOP et isoler la cause',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Moyen',
    duree: '25 - 60 min',
    intro:
      'Un écran bleu (BSOD) donne presque toujours le nom exact du suspect : disque mourant, RAM instable, pilote vidéo/Wi-Fi après mise à jour ou corruption système. Lire le code STOP évite de réinstaller pour rien.',
    outils: ['Téléphone pour photographier le code STOP', 'Clé USB MemTest86 / Live Linux'],
    pieces: ['SSD ou RAM selon diagnostic'],
    recherche: 'Windows blue screen BSOD fix',
    motsCles: ['bsod', 'ecran bleu', 'stop', '0x0000007b', 'whea', 'memory_management', 'video_tdr', 'kernel_data'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour', 'Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'Plus aucun écran bleu après redémarrage, tests stabilité RAM/disque et mise à jour pilotes.',
      pieceACommander: 'SSD (si KERNEL_DATA_INPAGE / UNMOUNTABLE_BOOT_VOLUME) ou RAM (si MEMORY_MANAGEMENT).',
      boutiqueInsertech: 'Remplacement composant ou réinstallation propre.',
      irreparable: 'Erreurs WHEA_UNCORRECTABLE_ERROR répétées sans surchauffe ni overclocking (CPU/carte mère HS).'
    },
    etapes: [
      {
        titre: 'Classer le code STOP selon le symptôme',
        lignes: [
          'Disque / fichiers : `INACCESSIBLE_BOOT_DEVICE`, `UNMOUNTABLE_BOOT_VOLUME`, `KERNEL_DATA_INPAGE_ERROR`, `NTFS_FILE_SYSTEM` -> vérifier SMART et chkdsk.',
          'Mémoire RAM : `MEMORY_MANAGEMENT`, `PAGE_FAULT_IN_NONPAGED_AREA` -> tester RAM barrette par barrette.',
          'Pilotes / GPU : `IRQL_NOT_LESS_OR_EQUAL`, `VIDEO_TDR_FAILURE`, `SYSTEM_THREAD_EXCEPTION_NOT_HANDLED` -> mode sans échec et rollback pilote.',
          '!`WHEA_UNCORRECTABLE_ERROR` signale une erreur matérielle critique (surchauffe, SSD NVMe qui décroche ou CPU).'
        ],
        detail:
          'Si le code apparaît juste après une mise à jour Windows, entrer en WinRE > Dépannage > Options avancées > Désinstaller des mises à jour permet souvent de débloquer le PC en 3 minutes.'
      },
      {
        titre: 'Démarrer en Mode sans échec et lire les derniers journaux',
        lignes: [
          'Accéder à WinRE > Options avancées > Paramètres > Redémarrer > touche 4 (Mode sans échec).',
          'Inspecter les minidumps ou derniers événements critiques pour repérer le nom du fichier `.sys` fautif (ex. `nvlddmkm.sys`, `rtwlane.sys`).'
        ],
        commandes: [
          cmd('bsod-win-events', 'windows', 'Lister les derniers arrêts critiques', 'Get-WinEvent -FilterHashtable @{LogName="System"; Id=41,1001,6008} -MaxEvents 10 | Format-List TimeCreated,Id,Message', 'Affiche les codes BugCheck enregistrés avant les redémarrages.', 'lecture'),
          cmd('bsod-win-dump', 'windows', 'Lister les fichiers minidump récents', 'dir C:\\Windows\\Minidump', 'Confirme la date des crashs récents.', 'lecture')
        ]
      },
      {
        titre: 'Appliquer le correctif ciblé',
        lignes: [
          'Pilote fautif : Gestionnaire de périphériques > Propriétés > Pilote > Restaurer le pilote (ou désinstaller avec suppression du pilote).',
          'Système corrompu : lancer `sfc /scannow` et `DISM` puis revérifier la santé SMART du disque.'
        ]
      }
    ]
  },
  {
    id: 'win-lent-optimisation',
    titre: 'Windows lent ou disque à 100 % : audit démarrage, services et bloatwares',
    appareil: 'PC ou portable Windows 10/11',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Très facile',
    duree: '20 - 40 min',
    intro:
      'Un Windows lent n’est pas toujours infecté : espace disque < 10 %, double antivirus (McAfee + Avast + Defender), applications lourdes au démarrage ou indexation sur un vieux HDD expliquent la majorité des ralentissements.',
    outils: ['Gestionnaire des tâches Windows', 'Clé USB outil diagnostic'],
    pieces: ['SSD si HDD saturé à 100 % en permanence', 'RAM si <= 4 Go'],
    recherche: 'Windows slow 100 disk fix',
    motsCles: ['lent', 'rame', '100%', 'demarrage', 'antivirus', 'stockage', 'bloatware', 'optimisation'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour', 'Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'CPU < 15 % et Disque < 20 % au repos, > 15 % d’espace libre sur C:.',
      pieceACommander: 'SSD ou barrette RAM si la lenteur est matérielle (HDD à 100 % ou 4 Go RAM saturés).',
      boutiqueInsertech: 'Passage SSD ou migration Linux Mint si PC ancien.',
      irreparable: 'Disque présentant des erreurs SMART critiques (remplacer d’urgence).'
    },
    etapes: [
      {
        titre: 'Diagnostiquer le goulot dans le Gestionnaire des tâches',
        lignes: [
          'Ouvrir `Ctrl + Maj + Échap` > onglet Performance : noter CPU, Mémoire (% utilisé) et Disque C: (% actif + temps de réponse en ms).',
          'i:Un HDD avec temps de réponse > 100 ms à 100 % même sans rien faire doit être remplacé par un SSD : le nettoyage logiciel seul ne suffira pas.'
        ],
        commandes: [
          cmd('win-slow-space', 'windows', 'Vérifier espace libre et RAM', 'Get-PSDrive C | Select Used,Free; Get-CimInstance Win32_OperatingSystem | Select TotalVisibleMemorySize,FreePhysicalMemory', 'Contrôle rapide sans ouvrir plusieurs fenêtres.', 'lecture')
        ]
      },
      {
        titre: 'Alléger démarrage, doublons antivirus et espace disque',
        lignes: [
          '!Ne jamais désinstaller un logiciel ou supprimer des fichiers sans demander l’accord explicite du participant.',
          'Désinstaller les antivirus tiers expirés ou redondants (Microsoft Defender suffit largement) et les utilitaires « nettoyeurs » publicitaires.',
          'Onglet Démarrage : désactiver les applications à fort impact (Teams, OneDrive inutile, lanceurs de jeux, Adobe).'
        ],
        detail:
          'Vider les fichiers temporaires Windows Update et la corbeille via Paramètres > Système > Stockage > Fichiers temporaires (peut libérer 10 à 30 Go).'
      },
      {
        titre: 'Vérifier les fichiers système et conseiller la suite',
        lignes: [
          'Désactiver le Démarrage rapide dans Options d’alimentation si Windows ne fait jamais de vrai redémarrage propre.',
          'Si le PC a <= 4 Go de RAM ou un HDD mécanique, expliquer clairement l’option SSD ou Linux Mint au participant.'
        ]
      }
    ]
  },
  {
    id: 'win-dism-sfc',
    titre: 'Réparer les fichiers Windows corrompus : DISM, SFC et CHKDSK',
    appareil: 'PC ou portable Windows 10/11',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '25 - 50 min',
    intro:
      'Menu Démarrer bloqué, Paramètres qui plantent ou erreurs système après coupure de courant : le duo DISM puis SFC vérifie et répare les fichiers protégés de Windows sans toucher aux logiciels ni aux données.',
    outils: ['Clé USB Windows (comme source /Source si hors-ligne)'],
    pieces: [],
    recherche: 'Windows DISM SFC repair',
    motsCles: ['dism', 'sfc', 'scannow', 'chkdsk', 'corrompu', 'menu demarrer'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'SFC termine sans violation d’intégrité ou après réparation réussie et les fonctions Windows répondent.',
      pieceACommander: 'SSD si CHKDSK révèle des secteurs défectueux croissants.',
      boutiqueInsertech: 'Réinstallation sur place (Mise à niveau de réparation avec ISO) en atelier.',
      irreparable: 'Échecs DISM/SFC répétés sur disque sain (privilégier une réinstallation propre après sauvegarde).'
    },
    etapes: [
      {
        titre: 'Contrôler le disque avant d’écrire dessus',
        lignes: [
          DONNEES,
          '!Ne lancer `chkdsk /f` qu’après avoir vérifié que le disque n’a pas de secteurs physiques instables (état SMART sain).',
          'Ouvrir PowerShell ou CMD en tant qu’Administrateur.'
        ],
        commandes: [
          cmd('sfc-chkdsk-ro', 'windows', 'Vérifier NTFS en lecture seule (sans risque)', 'chkdsk C:', 'Inspecte le système de fichiers sans modifier le disque.', 'lecture')
        ]
      },
      {
        titre: 'Réparer le magasin de composants (DISM) puis les fichiers (SFC)',
        lignes: [
          'Toujours lancer DISM AVANT SFC : SFC puise ses fichiers de secours dans le magasin réparé par DISM.',
          'i:Hors-ligne, ajouter `/Source:WIM:E:\\sources\\install.wim:1 /LimitAccess` (adapter la lettre E: de la clé USB Windows).'
        ],
        detail:
          'L’exécution de DISM peut sembler bloquée à 62,3 % pendant plusieurs minutes : ne pas fermer la fenêtre, attendre qu’elle termine.',
        commandes: [
          cmd('sfc-dism-online', 'windows', 'DISM ScanHealth + RestoreHealth', 'DISM /Online /Cleanup-Image /RestoreHealth', 'Répare l’image système Windows (nécessite réseau ou paramètre /Source hors-ligne).', 'modification'),
          cmd('sfc-scannow', 'windows', 'Vérifier et réparer fichiers système', 'sfc /scannow', 'Remplace les fichiers système corrompus.', 'modification')
        ]
      },
      {
        titre: 'Redémarrer et confirmer',
        lignes: [
          'Redémarrer complètement (Maj + Redémarrer ou `shutdown /r /t 0`).',
          'Tester l’ouverture du Menu Démarrer, Windows Update et des applications.'
        ]
      }
    ]
  },
  {
    id: 'win-bitlocker',
    titre: 'BitLocker bloque le PC : retrouver la clé de récupération et suspendre le chiffrement',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Depuis Windows 10/11, le chiffrement d’appareil s’active souvent automatiquement avec le compte Microsoft. Une mise à jour BIOS ou un changement de carte mère déclenche alors l’écran bleu BitLocker demandant 48 chiffres.',
    outils: ['Téléphone du participant (pour accéder à son compte Microsoft)'],
    pieces: [],
    recherche: 'BitLocker recovery key',
    motsCles: ['bitlocker', '48 chiffres', 'cle recuperation', 'chiffrement', 'tpm', 'compte microsoft'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur', 'Sauvegarde / transfert de données'],
    criteresArret: {
      repare: 'Clé de 48 chiffres saisie par le participant et BitLocker suspendu ou désactivé si souhaité.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Réinstallation complète (effacement) uniquement si le participant confirme l’absence totale de clé et accepte la perte des données.',
      irreparable: 'Données irrécupérables sans la clé de 48 chiffres (impossible de contourner le chiffrement AES).'
    },
    etapes: [
      {
        titre: 'Comprendre ce qui est possible et retrouver la clé',
        lignes: [
          '!Aucune commande ni outil ne peut déchiffrer BitLocker sans la clé de récupération à 48 chiffres ou le mot de passe d’origine.',
          'Laisser le participant se connecter sur SON téléphone à son compte Microsoft (`account.microsoft.com/devices/recoverykey`) ou vérifier ses comptes professionnels/scolaires.'
        ],
        detail:
          'Si l’écran BitLocker est apparu juste après un changement de réglage BIOS (ex. Secure Boot désactivé pour tester Linux, ou TPM désactivé), réactiver TPM et Secure Boot dans le BIOS fait souvent disparaître la demande de clé sans avoir besoin de la taper !'
      },
      {
        titre: 'Vérifier l’état BitLocker une fois déverrouillé',
        lignes: [
          'Vérifier les volumes chiffrés et imprimer/enregistrer une copie de la clé pour le participant sur papier ou sa clé USB.',
          'Suspendre BitLocker avant toute mise à jour BIOS ou manipulation matérielle.'
        ],
        commandes: [
          cmd('bit-status', 'windows', 'Vérifier état BitLocker (Admin)', 'manage-bde -status', 'Affiche si le volume est chiffré, verrouillé et la méthode de protection.', 'lecture'),
          cmd('bit-protectors', 'windows', 'Afficher la clé de récupération (Admin)', 'manage-bde -protectors -get C:', 'Affiche l’ID et les 48 chiffres une fois Windows ouvert.', 'lecture')
        ]
      },
      {
        titre: 'Si aucune clé n’existe nulle part',
        lignes: [
          'Expliquer clairement au participant que les données chiffrées ne sont pas récupérables.',
          'Si le participant souhaite seulement réutiliser l’ordinateur, proposer une réinstallation propre ou Linux Mint.'
        ]
      }
    ]
  },
  {
    id: 'win-update-bloque',
    titre: 'Windows Update bloqué ou en échec : vider le cache et réinitialiser les services',
    appareil: 'PC ou portable Windows 10/11',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '25 - 50 min',
    intro:
      'Mises à jour bloquées à 0 % ou 99 %, erreur 0x80070002 / 0x800f0922 : un dossier SoftwareDistribution corrompu ou un manque d’espace sur la partition système/EFI bloque la file.',
    outils: ['PowerShell / CMD Administrateur'],
    pieces: [],
    recherche: 'Windows Update stuck reset',
    motsCles: ['windows update', '0x80070002', '0x800f0922', 'softwaredistribution', 'mise a jour'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Windows Update télécharge et installe les correctifs sans code d’erreur.',
      pieceACommander: 'SSD plus grand si disque C: saturé (< 15 Go libres).',
      boutiqueInsertech: 'Mise à niveau manuelle via ISO Windows en atelier.',
      irreparable: 'PC incompatible Windows 11 bloqué en fin de support (proposer Linux Mint).'
    },
    etapes: [
      {
        titre: 'Vérifier l’espace libre sur C: et les erreurs récentes',
        lignes: [
          'Une mise à jour majeure demande au moins 15 à 20 Go libres sur C:.',
          '!Ne pas interrompre un redémarrage en cours « Préparation de Windows » avant au moins 45 minutes sur un vieux HDD.'
        ]
      },
      {
        titre: 'Réinitialiser le cache SoftwareDistribution et catroot2',
        lignes: [
          'Arrêter les services `wuauserv`, `bits`, `cryptsvc`, renommer `SoftwareDistribution` en `.old`, puis relancer les services.'
        ],
        detail:
          'L’erreur `0x800f0922` indique souvent une partition EFI (réservée au système) pleine (ex. vieilles polices HP). Libérer ou nettoyer les fichiers inutiles dans la partition EFI ou mettre à niveau via ISO.',
        commandes: [
          cmd('wu-reset', 'windows', 'Réinitialiser cache Windows Update (Admin)', 'net stop wuauserv && net stop bits && ren C:\\Windows\\SoftwareDistribution SoftwareDistribution.old && net start wuauserv && net start bits', 'Purge proprement le cache de téléchargement corrompu.', 'modification')
        ]
      },
      {
        titre: 'Relancer DISM et tester la recherche de mises à jour',
        lignes: [
          'Lancer `DISM /Online /Cleanup-Image /RestoreHealth` puis relancer Paramètres > Windows Update.',
          'Sur un PC de plus de 8 ans non compatible Windows 11, présenter l’option Linux Mint.'
        ]
      }
    ]
  },
  {
    id: 'win-malwares',
    titre: 'Publicités envahissantes et navigateur détourné : nettoyage sans réinstaller',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '25 - 50 min',
    intro:
      'Fausses alertes virus en bas à droite, moteur de recherche inconnu ou extensions imposées : il s’agit presque toujours de notifications web abusives et de programmes indésirables (PUP/adware), faciles à nettoyer.',
    outils: ['Microsoft Defender (inclus)', 'Clé USB outil analyse hors-ligne'],
    pieces: [],
    recherche: 'remove malware Windows',
    motsCles: ['virus', 'malware', 'adware', 'pub', 'notifications', 'navigateur', 'mcafee faux', 'pup'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour', 'Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'Plus aucune fausse alerte, navigateurs réinitialisés et analyse Defender propre.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Réinstallation propre en atelier si infection persistante.',
      irreparable: 'Rançongiciel ayant chiffré les fichiers : ne rien effacer, sauvegarder une copie brute et orienter vers des spécialistes cybersécurité.'
    },
    etapes: [
      {
        titre: 'Couper les fausses notifications de sites web (cause #1)',
        lignes: [
          'Les popups « Votre PC est infecté (5 virus) » viennent presque toujours de Chrome/Edge/Firefox autorisant un site douteux.',
          'Ouvrir Paramètres du navigateur > Confidentialité et sécurité > Paramètres des sites > Notifications : supprimer tous les sites inconnus.'
        ],
        detail:
          'Astuce terrain : ces fausses alertes imitent le logo McAfee ou Windows Defender. Montrer au participant comment reconnaître l’URL du site sous le titre de la notification.'
      },
      {
        titre: 'Retirer extensions douteuses et programmes indésirables',
        lignes: [
          DONNEES,
          '!Ne jamais désinstaller un logiciel sans l’accord du participant.',
          'Paramètres > Applications : trier par date d’installation et retirer les logiciels publicitaires.',
          'Vérifier les extensions installées dans chaque navigateur et réinitialiser page d’accueil / moteur de recherche.'
        ]
      },
      {
        titre: 'Lancer Defender hors-ligne et contrôler les tâches planifiées',
        lignes: [
          'Lancer une analyse complète puis une analyse Microsoft Defender Offline (redémarre le PC avant Windows).',
          'Conseiller au participant de changer ses mots de passe critiques s’il a entré des identifiants sur un faux écran.'
        ],
        commandes: [
          cmd('def-scan', 'windows', 'Lancer analyse rapide Defender (PowerShell Admin)', 'Start-MpScan -ScanType QuickScan', 'Déclenche immédiatement une analyse sans passer par les menus.', 'lecture')
        ]
      }
    ]
  },
  {
    id: 'win-reinstallation',
    titre: 'Réinstaller Windows 10 ou 11 proprement depuis une clé USB',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Moyen',
    duree: '45 - 90 min',
    intro:
      'Quand le système est irrécupérable ou trop encombré, une installation propre depuis une clé USB officielle repart à neuf. La licence numérique liée à la carte mère se réactive automatiquement une fois connecté.',
    outils: ['Clé USB Windows 10/11 (8 Go+)', 'Disque externe pour sauvegarde'],
    pieces: [],
    recherche: 'Windows clean install USB',
    motsCles: ['reinstaller', 'windows 10', 'windows 11', 'cle usb', 'formatage', 'oobe', 'licence'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Windows installé, pilotes Wi-Fi/vidéo fonctionnels, données restaurées et licence activée.',
      pieceACommander: 'SSD si installation échoue à répétition ou disque très lent.',
      boutiqueInsertech: 'Réinstallation complète + transfert données en atelier.',
      irreparable: 'Appareil trop ancien (< 4 Go RAM / pas de pilote) -> proposer Linux Mint.'
    },
    etapes: [
      {
        titre: 'Sauvegarder tous les dossiers et vérifier les comptes',
        lignes: [
          DONNEES,
          'Copier Documents, Bureau, Images, Téléchargements et exporter les favoris du navigateur.',
          'Vérifier que le participant connaît l’adresse et le mot de passe de ses courriels/comptes importants.'
        ]
      },
      {
        titre: 'Démarrer sur la clé en mode UEFI et choisir la bonne cible',
        lignes: [
          'Ouvrir le Boot Menu du fabricant (F12, F9, Échap ou F8) et choisir la clé USB UEFI.',
          'Sélectionner « Je n’ai pas de clé de produit » puis exactement la même édition qu’avant (Famille ou Pro).',
          '!En « Personnalisé », supprimer uniquement les partitions du disque système : ne jamais effacer un deuxième disque de données !'
        ],
        detail:
          'Sur certains portables Intel 11e/12e/13e gén (VMD/IRST), aucun disque n’apparaît à l’installation de Windows : soit désactiver VMD dans le BIOS, soit charger le pilote Intel RST depuis la clé USB.'
      },
      {
        titre: 'Finaliser sans bloquer le participant et restaurer',
        lignes: [
          'Si le participant ne veut pas créer de compte Microsoft (ou hors-ligne sous Windows 11), `Shift + F10` puis `start ms-cxh:localonly` ou `oobe\\bypassnro` permet un compte local.',
          'Restaurer les fichiers sauvegardés et lancer Windows Update + pilotes essentiels.'
        ],
        commandes: [
          cmd('win-oobe-local', 'windows', 'Créer compte local à l’installation Win 11', 'oobe\\bypassnro', 'Dans l’assistant initial (Shift+F10), redémarre et affiche l’option « Je n’ai pas Internet ».', 'modification')
        ]
      }
    ]
  },
  {
    id: 'win-mot-de-passe',
    titre: 'Mot de passe ou session Windows oublié : options légitimes et vérifications',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['lenteur_os'],
    difficulte: 'Facile',
    duree: '15 - 40 min',
    intro:
      'Avant de tout réinstaller pour un mot de passe oublié, on vérifie d’abord la disposition du clavier (CA-FR vs US !), le verrouillage numérique, la réinitialisation en ligne du compte Microsoft ou la présence d’un autre compte admin.',
    outils: ['Téléphone du participant', 'Clé USB Live Linux (sauvegarde si non chiffré)'],
    pieces: [],
    recherche: 'Windows forgot password reset',
    motsCles: ['mot de passe', 'mdp', 'session', 'pin', 'clavier qwerty', 'compte microsoft', 'verrouille'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur', 'Sauvegarde / transfert de données'],
    criteresArret: {
      repare: 'Participant reconnecté à sa session avec ses documents intacts.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Sauvegarde (si non BitLocker) + réinstallation propre en atelier avec l’accord du propriétaire.',
      irreparable: 'Session verrouillée + BitLocker sans aucune clé de récupération (données inaccessibles).'
    },
    etapes: [
      {
        titre: 'Écarter les erreurs de saisie les plus fréquentes',
        lignes: [
          'Cliquer sur l’icône langue en bas à droite de l’écran de verrouillage : souvent passée de `FRA (CMS)` à `ENG (US)`, ce qui déplace les symboles (@, /, é, ?).',
          'Vérifier `Verr Maj` et `Verr Num` (ou brancher un clavier USB si une touche interne est morte).',
          'Cliquer sur « J’ai oublié mon code PIN » ou « Options de connexion » pour tenter le mot de passe du compte Microsoft.'
        ]
      },
      {
        titre: 'Réinitialiser un compte Microsoft depuis le téléphone du participant',
        lignes: [
          'Laisser le participant réinitialiser son mot de passe sur son propre téléphone via SMS/courriel de secours.',
          '!Respect Loi 25 : ne jamais demander, noter ni lire les mots de passe personnels du participant.'
        ],
        detail:
          'Une fois le mot de passe Microsoft changé sur le téléphone, il faut que l’ordinateur soit connecté au Wi-Fi/Ethernet (icône réseau en bas à droite de l’écran de verrouillage) pour recevoir le nouveau mot de passe.'
      },
      {
        titre: 'Si compte local bloqué sans sauvegarde de récupération',
        lignes: [
          'Vérifier si le disque est non chiffré depuis une clé Live Linux afin de sauvegarder les photos/documents.',
          'Proposer ensuite une réinstallation propre (Windows ou Linux Mint) avec un mot de passe simple mémorisable choisi par le participant.'
        ]
      }
    ]
  },
  {
    id: 'win-pilotes',
    titre: 'Pilote manquant ou périphérique en erreur : identifier par ID matériel hors-ligne',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['wifi', 'ecran', 'clavier_ports'],
    difficulte: 'Moyen',
    duree: '20 - 45 min',
    intro:
      'Triangle jaune dans le Gestionnaire de périphériques, pas de son ou pas de Wi-Fi après réinstallation : relever l’identifiant matériel (`VEN_xxxx&DEV_xxxx`) permet de trouver le pilote exact sans deviner.',
    outils: ['Clé USB / partage de connexion téléphone pour transfert pilote'],
    pieces: ['Adaptateur USB Wi-Fi temporaire pour lancer Windows Update'],
    recherche: 'Windows missing driver device manager',
    motsCles: ['pilote', 'driver', 'triangle jaune', 'hardware id', 'ven_', 'dev_', 'gestionnaire peripheriques'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Périphérique reconnu sans erreur et fonctionnel (Wi-Fi, son, pavé tactile ou graphique).',
      pieceACommander: 'Dongle USB Wi-Fi si carte interne obsolète sans pilote Windows 11.',
      boutiqueInsertech: 'Fourniture d’un adaptateur USB compatible.',
      irreparable: 'Périphérique absent du bus PCI/USB même en Live Linux (panne matérielle).'
    },
    etapes: [
      {
        titre: 'Lister les périphériques en erreur et leur Hardware ID',
        lignes: [
          'Ouvrir `devmgmt.msc` (Gestionnaire de périphériques) ou lancer la commande PowerShell pour obtenir les codes `VEN_` et `DEV_`.',
          'Vérifier s’il existe d’anciens pilotes déjà présents dans le magasin local Windows ou dans `C:\\SWSetup` / `C:\\Drivers`.'
        ],
        commandes: [
          cmd('drv-win-id', 'windows', 'Obtenir ID matériel des périphériques en erreur', 'Get-PnpDevice -Status Error | ForEach-Object { [pscustomobject]@{Name=$_.FriendlyName; HardwareID=($_ | Get-PnpDeviceProperty -KeyName DEVPKEY_Device_HardwareIds).Data[0]} }', 'Donne exactement VEN_xxxx&DEV_xxxx (ex. VEN_8086 = Intel, VEN_10EC = Realtek).', 'lecture')
        ]
      },
      {
        titre: 'Débloquer rapidement le réseau pour récupérer les pilotes officiels',
        lignes: [
          'Brancher le téléphone du participant en partage USB (tethering) ou utiliser une clé Wi-Fi USB d’atelier pour accéder temporairement au réseau.',
          'Lancer Windows Update > Mises à jour facultatives > Mises à jour de pilotes.',
          '!Éviter absolument les logiciels tiers « Driver Booster / DriverPack » qui installent des publicités.'
        ]
      },
      {
        titre: 'Vérifier sur le site du fabricant si besoin',
        lignes: [
          'Chercher par numéro de série / Service Tag sur un poste connecté si un pilote chipset ou pavé I2C manque encore.',
          'Tester la fonctionnalité complète après redémarrage.'
        ]
      }
    ]
  }
];
