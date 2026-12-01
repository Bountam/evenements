import { DONNEES, cmd, type FicheSource } from './helpers';

export const FICHES_DONNEES_RESEAU: FicheSource[] = [
  {
    id: 'sauvetage-donnees',
    titre: 'Récupérer les fichiers d’un PC qui ne démarre plus (Live USB + Lecture seule)',
    appareil: 'Portable ou PC tour',
    categories: ['laptop', 'pc_tour'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Facile',
    duree: '20 - 90 min',
    intro:
      'Tant que le disque est sain, une clé Live Linux permet de copier toutes les photos et documents sur un disque externe sans modifier l’ordinateur. Si le disque claque ou fige, on s’arrête ou on image avec `ddrescue`.',
    outils: ['Clé USB Live Linux (Ventoy)', 'Disque externe vide du participant ou tampon vérifié', 'Adaptateur USB SATA/NVMe'],
    pieces: [],
    recherche: "recover data from computer that won't boot",
    motsCles: ['recuperation', 'donnees', 'photos', 'documents', 'live usb', 'copier', 'bitlocker'],
    actionsSuggerees: ['Sauvegarde / transfert de données'],
    criteresArret: {
      repare: 'Tous les dossiers prioritaires copiés et plusieurs fichiers ouverts/vérifiés sur le support externe.',
      pieceACommander: 'SSD neuf si le disque interne est en fin de vie.',
      boutiqueInsertech: 'Transfert complet ou clonage sécurisé en atelier.',
      irreparable: 'Disque qui claque (têtes cassées) ou chiffré BitLocker sans clé -> orienter vers laboratoire spécialisé si données critiques.'
    },
    etapes: [
      {
        titre: 'Écouter et contrôler la santé du disque AVANT de copier',
        lignes: [
          '!Si le disque mécanique émet des cliquetis répétitifs (« clic de la mort »), éteindre immédiatement : chaque minute de rotation aggrave les rayures.',
          'Démarrer sur Linux Mint Live, ouvrir Disques (`gnome-disks`) ou `smartctl` pour vérifier l’état SMART.'
        ],
        commandes: [
          cmd('data-lsblk', 'linux', 'Repérer disque interne et disque externe', 'lsblk -o NAME,SIZE,FSTYPE,LABEL,MOUNTPOINT', 'Affiche toutes les partitions sans rien monter.', 'lecture')
        ]
      },
      {
        titre: 'Monter en lecture seule (surtout si Windows est en veille prolongée)',
        lignes: [
          'Si le gestionnaire de fichiers refuse de monter la partition Windows (« hibernation / fast startup »), la monter manuellement en lecture seule `-o ro`.',
          'r:Si la partition est chiffrée BitLocker, le gestionnaire de fichiers demandera la clé de 48 chiffres du participant.'
        ],
        commandes: [
          cmd('data-mount-ro', 'linux', 'Monter partition Windows en lecture seule (adapter sda3)', 'sudo mkdir -p /mnt/sauve && sudo mount -t ntfs3 -o ro /dev/sda3 /mnt/sauve', 'Protège 100 % le disque d’origine contre toute écriture accidentelle.', 'lecture')
        ]
      },
      {
        titre: 'Copier par ordre d’importance et vérifier',
        lignes: [
          'Copier d’abord `/Users/<Nom>/Pictures`, `Documents`, `Desktop`, `Favorites` avant les gros téléchargements.',
          'Toujours COPIER (jamais Couper) et ouvrir 2–3 photos/PDF sur le disque cible avant d’éteindre.',
          '!Si des fichiers ont été copiés temporairement sur un SSD de l’équipe, les transférer puis les effacer devant le participant.'
        ]
      }
    ]
  },
  {
    id: 'diag-smart-disque',
    titre: 'Diagnostic SMART du disque : lire les attributs critiques et décider quand arrêter',
    appareil: 'Portable ou PC tour',
    categories: ['laptop', 'pc_tour'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Facile',
    duree: '10 - 25 min',
    intro:
      'Un disque qui affiche « Prudence / Caution » ou des secteurs réalloués/en attente provoque des lenteurs extrêmes, des écrans bleus et finira par lâcher brutalement. Savoir lire 4 attributs SMART évite de perdre les données du participant.',
    outils: ['Clé Live Linux (`smartctl`) ou CrystalDiskInfo Windows'],
    pieces: ['SSD de remplacement'],
    recherche: 'check hard drive SMART health',
    motsCles: ['smart', 'smartctl', 'crystaldiskinfo', 'secteurs realloues', 'c5', '05', 'nvme'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Diagnostic partagé avec le visiteur'],
    pieceSuggerree: 'Disque SSD / NVMe',
    criteresArret: {
      repare: 'SMART sain (0 secteur réalloué/en attente, usure NVMe normale).',
      pieceACommander: 'SSD neuf dès qu’un secteur réalloué/en attente > 0 ou erreur média NVMe.',
      boutiqueInsertech: 'Clonage d’urgence vers SSD neuf en atelier.',
      irreparable: 'Disque non reconnu en SMART / taille 0 Mo (contrôleur SSD HS).'
    },
    etapes: [
      {
        titre: 'Lire les attributs SMART en une commande',
        lignes: [
          'Repérer le disque (`/dev/sda` ou `/dev/nvme0n1`) avec `lsblk` puis interroger `smartctl`.',
          'Sur HDD/SATA, surveiller : `05 Reallocated_Sector_Ct`, `C5 Current_Pending_Sector`, `C6 Offline_Uncorrectable`, `C7 UDMA_CRC_Error_Count` (souvent câble SATA lâche sur PC tour !).'
        ],
        detail:
          'Sur un SSD NVMe, regarder `Critical Warning` (doit être 0x00), `Percentage Used` (usure > 90 % = fin de vie proche) et `Media and Data Integrity Errors` (doit être 0).',
        commandes: [
          cmd('smart-info', 'linux', 'Lire santé SMART complète (adapter sda/nvme0n1)', 'sudo smartctl -H -A /dev/sda', 'Affiche PASSED/FAILED et la table complète des attributs critiques.', 'lecture')
        ]
      },
      {
        titre: 'Appliquer la règle de sécurité atelier',
        lignes: [
          '!Si `05`, `C5` ou `C6` est > 0 : NE PAS lancer de test long SMART, NE PAS défragmenter, NE PAS lancer `chkdsk /r` avant d’avoir sauvegardé ou cloné !'
        ]
      },
      {
        titre: 'Expliquer et planifier le remplacement',
        lignes: [
          'Montrer le résultat au participant et recommander le passage à un SSD neuf avec clonage ou installation propre.'
        ]
      }
    ]
  },
  {
    id: 'clonage-ddrescue',
    titre: 'Cloner un disque instable ou avec secteurs défectueux : GNU ddrescue',
    appareil: 'Disque dur / SSD malade',
    categories: ['laptop', 'pc_tour'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Difficile',
    duree: '45 - 120 min',
    intro:
      'Une copie classique Windows fige ou plante dès le premier secteur illisible. `ddrescue` saute d’abord les zones abîmées pour sauver 99 % des zones saines rapidement, puis revient tenter les secteurs difficiles grâce à son fichier journal.',
    outils: ['Clé USB Live Linux (avec gddrescue)', 'Disque de destination >= taille source'],
    pieces: ['SSD/disque cible neuf'],
    recherche: 'ddrescue clone failing hard drive',
    motsCles: ['ddrescue', 'secteurs defectueux', 'clonage', 'mapfile', 'disque malade'],
    actionsSuggerees: ['Sauvegarde / transfert de données'],
    pieceSuggerree: 'Disque SSD / NVMe',
    criteresArret: {
      repare: 'Image/clone récupéré et fichiers lisibles depuis la copie (jamais depuis l’original).',
      pieceACommander: 'SSD neuf de capacité >= disque source.',
      boutiqueInsertech: 'Poursuivre une copie longue (> 2 h) en atelier.',
      irreparable: 'Le disque source se déconnecte du bus USB/SATA au bout de 10 s ou claque.'
    },
    etapes: [
      {
        titre: 'Brancher en SATA direct si possible et identifier source vs cible',
        lignes: [
          DONNEES,
          '!ERREUR FATALE POSSIBLE : inverser source (`if`) et destination (`of`) détruit irrémédiablement toutes les données. Vérifier 3 fois avec `lsblk` !',
          'Privilégier un branchement SATA interne plutôt qu’un adaptateur USB bas de gamme qui décroche aux erreurs.'
        ],
        commandes: [
          cmd('ddr-lsblk', 'linux', 'Vérifier disques exacts avant ddrescue', 'lsblk -o NAME,SIZE,MODEL,SERIAL', 'Identifie de façon certaine quel disque est le malade et quel est le vide.', 'lecture')
        ]
      },
      {
        titre: 'Passe 1 : sauver d’abord tout ce qui se lit vite (`-n`)',
        lignes: [
          'Toujours utiliser un fichier map (`rescue.map`) pour pouvoir reprendre si le PC coupe.',
          'La passe `-n` (no-scrape) récupère le maximum de données saines sans s’acharner sur les blocs lents.'
        ],
        commandes: [
          cmd('ddr-pass1', 'linux', 'Passe rapide sans réessai (adapter sdX / sdY)', 'sudo ddrescue -f -n /dev/sdX /dev/sdY rescue.map', 'Copie toutes les zones saines de sdX vers sdY en enregistrant la carte des erreurs.', 'destructif')
        ]
      },
      {
        titre: 'Passe 2 : gratter les secteurs difficiles puis travailler sur la COPIE',
        lignes: [
          'Si des zones restent à récupérer : lancer `sudo ddrescue -d -f -r3 /dev/sdX /dev/sdY rescue.map`.',
          'Débrancher ensuite le disque malade et exécuter `fsck` / `TestDisk` uniquement sur le disque cloné.'
        ]
      }
    ]
  },
  {
    id: 'testdisk-photorec',
    titre: 'Partition disparue (RAW) ou fichiers effacés : TestDisk et PhotoRec',
    appareil: 'Disque dur, SSD ou clé USB',
    categories: ['laptop', 'pc_tour', 'autre'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Moyen',
    duree: '30 - 90 min',
    intro:
      'Clé USB qui demande « Vous devez formater le disque » (partition RAW) ou suppression accidentelle de photos : TestDisk répare la table de partitions ou extrait les fichiers sans écrire sur le support d’origine.',
    outils: ['Clé Live Linux avec testdisk/photorec', 'Disque externe de destination vide'],
    pieces: [],
    recherche: 'TestDisk recover lost partition PhotoRec',
    motsCles: ['testdisk', 'photorec', 'raw', 'formater', 'partition perdue', 'fichiers supprimes'],
    actionsSuggerees: ['Sauvegarde / transfert de données'],
    criteresArret: {
      repare: 'Partition restaurée ou fichiers récupérés et vérifiés sur un autre support.',
      pieceACommander: 'Nouvelle clé USB / SSD si le support a des blocs défectueux.',
      boutiqueInsertech: 'Récupération longue en atelier si disque de grosse capacité.',
      irreparable: 'TRIM déjà exécuté sur SSD après suppression ou support NAND mort.'
    },
    etapes: [
      {
        titre: 'Règle d’or : zéro écriture sur le support perdu',
        lignes: [
          DONNEES,
          '!Ne JAMAIS accepter la proposition Windows « Formater le disque », ni enregistrer les fichiers récupérés sur le même disque que la source.',
          'i:Sur un SSD interne avec TRIM actif, les fichiers supprimés sous Windows sont souvent effacés physiquement en quelques minutes.'
        ]
      },
      {
        titre: 'Copier les fichiers sans modifier la partition avec TestDisk',
        lignes: [
          'Lancer `sudo testdisk`, choisir `[Create]` log, sélectionner le support, choisir Intel/PC ou EFI GPT.',
          'Lancer `[Analyse]` > `[Quick Search]`. Quand la partition apparaît, appuyer sur `P` pour lister les fichiers et `C` pour les copier vers le disque externe AVANT de tenter `[Write]`.'
        ],
        commandes: [
          cmd('td-run', 'linux', 'Lancer TestDisk', 'sudo testdisk', 'Outil texte guidé : touche P pour lister les fichiers, C pour copier vers un autre disque.', 'lecture')
        ]
      },
      {
        titre: 'En dernier recours : PhotoRec (par signature de fichiers)',
        lignes: [
          'Si le système de fichiers est trop abîmé, lancer `sudo photorec` en ciblant uniquement les formats utiles (`File Opt` : jpg, pdf, docx) vers un disque externe.',
          'Prévenir le participant que PhotoRec récupère les fichiers sans leurs noms ni dossiers d’origine.'
        ]
      }
    ]
  },
  {
    id: 'reseau-windows-pile',
    titre: 'Wi-Fi ou Internet bloqué sous Windows : DNS, pile TCP/IP et proxy',
    appareil: 'PC ou portable Windows',
    categories: ['laptop', 'pc_tour'],
    os: ['windows'],
    domaines: ['wifi'],
    difficulte: 'Facile',
    duree: '15 - 30 min',
    intro:
      'Connecté au Wi-Fi « Pas d’Internet » ou pages qui refusent de charger : souvent un mauvais serveur DNS figé, un proxy résiduel d’adware, un VPN bloqué ou une pile Winsock corrompue.',
    outils: ['PowerShell / CMD Administrateur', 'Partage de connexion de test'],
    pieces: [],
    recherche: 'Windows WiFi connected no internet fix',
    motsCles: ['pas internet', 'dns', 'winsock', 'netsh', 'proxy', 'vpn', 'wifi connecte'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Navigation web et résolution DNS fonctionnelles sur Wi-Fi/Ethernet.',
      pieceACommander: 'Dongle Wi-Fi USB si carte Wi-Fi instable.',
      boutiqueInsertech: 'Adaptateur réseau USB disponible en boutique.',
      irreparable: 'Aucune détection sur aucun réseau ni en Live Linux (carte réseau HS).'
    },
    etapes: [
      {
        titre: 'Isoler IP/Passerelle vs DNS vs VPN/Proxy',
        lignes: [
          'Tester `ping 1.1.1.1` puis `ping wikipedia.org` : si `1.1.1.1` répond mais pas le nom de domaine, c’est uniquement un problème DNS.',
          'Vérifier Paramètres > Réseau et Internet > Proxy et VPN (désactiver tout proxy manuel inconnu laissé par un logiciel).'
        ],
        commandes: [
          cmd('net-diag', 'windows', 'Tester IP, passerelle et DNS', 'ipconfig /all && ping -n 2 1.1.1.1 && nslookup wikipedia.org', 'Distingue immédiatement coupure réseau complète vs blocage DNS.', 'lecture')
        ]
      },
      {
        titre: 'Réinitialiser la pile réseau Winsock / IP et oublier le profil',
        lignes: [
          'Oublier le réseau Wi-Fi connu et laisser le participant retaper son mot de passe (Loi 25).',
          '!Ne jamais noter ni enregistrer les mots de passe Wi-Fi du participant.'
        ],
        commandes: [
          cmd('net-reset', 'windows', 'Réinitialiser Winsock, IP et cache DNS (Admin)', 'netsh winsock reset && netsh int ip reset && ipconfig /flushdns', 'Répare la pile réseau Windows (redémarrage requis ensuite).', 'modification')
        ]
      },
      {
        titre: 'Redémarrer et confirmer la date/heure',
        lignes: [
          'Vérifier que la date et l’heure du PC sont exactes : une heure décalée bloque tous les sites HTTPS (« Connexion non privée »).'
        ]
      }
    ]
  },
  {
    id: 'imprimante-windows-bloquee',
    titre: 'Imprimante bloquée sous Windows : purger le spouleur et ports WSD/IP',
    appareil: 'PC Windows + Imprimante',
    categories: ['laptop', 'pc_tour', 'autre'],
    os: ['windows'],
    domaines: ['clavier_ports', 'wifi'],
    difficulte: 'Très facile',
    duree: '15 - 30 min',
    intro:
      'Document coincé « En cours d’impression » depuis des jours ou imprimante « Hors connexion » : vider le dossier du spouleur d’impression et remplacer un port WSD instable par une adresse IP ou un câble USB règle le problème.',
    outils: ['Câble USB-B imprimante (si disponible)', 'CMD Administrateur'],
    pieces: [],
    recherche: 'Windows printer stuck spooler reset',
    motsCles: ['imprimante', 'spooler', 'hors connexion', 'wsd', 'file impression', 'bloquee'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'File d’impression vide et page de test imprimée.',
      pieceACommander: 'Câble USB-B neuf si port USB abîmé.',
      boutiqueInsertech: 'Orientation si bourrage mécanique ou tête d’impression séchée.',
      irreparable: 'Erreur matérielle imprimante (tête bouchée irrécupérable ou engrenage cassé).'
    },
    etapes: [
      {
        titre: 'Purger la file d’impression bloquée (Spooler)',
        lignes: [
          'Quand un document refuse de s’annuler, arrêter le service `spooler`, vider `C:\\Windows\\System32\\spool\\PRINTERS` et relancer.'
        ],
        commandes: [
          cmd('print-spooler', 'windows', 'Vider et relancer le spouleur (Admin)', 'net stop spooler && del /Q /F %systemroot%\\System32\\spool\\PRINTERS\\*.* && net start spooler', 'Supprime tous les travaux coincés sans toucher aux pilotes.', 'modification')
        ]
      },
      {
        titre: 'Remplacer un port WSD par IP fixe ou USB',
        lignes: [
          '!Ne pas utiliser de câble USB > 3 mètres sur imprimante (pertes de paquets).',
          'En réseau Wi-Fi, si l’imprimante passe souvent « Hors connexion », désactiver « Utiliser l’imprimante hors connexion » ou configurer son port en TCP/IP standard plutôt que WSD.'
        ]
      },
      {
        titre: 'Tester une page de test',
        lignes: [
          'Imprimer une page de test Windows ou vérifier les bourrages papier / niveaux d’encre.'
        ]
      }
    ]
  },
  {
    id: 'chromebook-depannage',
    titre: 'Chromebook bloqué, lent ou ChromeOS endommagé : Powerwash & clé de récupération',
    appareil: 'Chromebook',
    categories: ['laptop'],
    os: ['autre'],
    domaines: ['lenteur_os', 'alimentation'],
    difficulte: 'Facile',
    duree: '20 - 45 min',
    intro:
      'Un Chromebook est simple à remettre en état grâce au redémarrage matériel EC (`Actualiser + Power`), au Powerwash ou à la restauration par clé USB. Point critique : les fichiers locaux non synchronisés dans Drive sont effacés au Powerwash.',
    outils: ['Clé USB 8 Go+ (pour utilitaire récupération Chromebook)', 'Téléphone / second PC'],
    pieces: ['Chargeur USB-C 45 W'],
    recherche: 'Chromebook recovery reset powerwash',
    motsCles: ['chromebook', 'chromeos', 'powerwash', 'esc refresh power', 'aue', 'fin support'],
    actionsSuggerees: ['Réinitialisation batterie / CMOS', 'Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'ChromeOS démarré normalement, Wi-Fi connecté et compte accessible.',
      pieceACommander: 'Chargeur USB-C 45 W ou batterie.',
      boutiqueInsertech: 'Remplacement par PC Linux reconditionné si Chromebook en fin de vie (AUE expirée) et verrouillé.',
      irreparable: 'Chromebook géré par une école/entreprise (Enterprise Enrollment) sans libération par l’administrateur d’origine.'
    },
    etapes: [
      {
        titre: 'Vérifier le chargeur USB-C et faire un Hard Reset matériel',
        lignes: [
          'Maintenir `Actualiser (flèche circulaire)` + appuyer sur `Power`, puis relâcher : réinitialise le contrôleur EC sans effacer les données.',
          '!Beaucoup de Chromebooks ne chargent pas avec un chargeur téléphone 15 W : tester avec un bloc USB-C >= 45 W.'
        ]
      },
      {
        titre: 'Powerwash (si lent ou profil corrompu)',
        lignes: [
          DONNEES,
          '!Le Powerwash efface le dossier « Téléchargements » local ! Sauvegarder d’abord les fichiers locaux sur clé USB ou Google Drive.',
          'Sur l’écran de connexion : `Ctrl + Alt + Maj + R` > Redémarrer > Powerwash.'
        ],
        detail:
          'Si le Chromebook affiche « Géré par… » (appareil scolaire ou professionnel), le Powerwash sera bloqué par l’administration : seul l’organisme propriétaire peut le désinscrire.'
      },
      {
        titre: 'Mode Récupération si « Chrome OS est manquant ou endommagé »',
        lignes: [
          'Maintenir `Échap + Actualiser + Power` pour afficher l’écran de récupération et lire l’identifiant du modèle en bas.',
          'Créer la clé de récupération pour ce modèle exact depuis un autre PC.'
        ]
      }
    ]
  }
];
