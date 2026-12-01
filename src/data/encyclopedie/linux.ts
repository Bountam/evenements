import { DONNEES, cmd, type FicheSource } from './helpers';

export const FICHES_LINUX: FicheSource[] = [
  {
    id: 'linux-mint-installation',
    titre: 'Fin de Windows 10 : installer Linux Mint et conserver les données',
    appareil: 'PC ou portable',
    categories: ['laptop', 'pc_tour'],
    os: ['windows', 'linux'],
    domaines: ['linux', 'lenteur_os'],
    difficulte: 'Facile',
    duree: '40 - 80 min',
    intro:
      'Un ordinateur refusé par Windows 11 ou ralenti par Windows 10 redevient rapide, sécurisé et durable avec Linux Mint. On teste systématiquement en session Live avant de toucher au disque.',
    outils: ['Clé USB Ventoy avec ISO Linux Mint XFCE / Cinnamon', 'Disque externe sauvegarde'],
    pieces: ['SSD si disque dur mécanique fatigué'],
    recherche: 'install Linux Mint',
    motsCles: ['linux', 'mint', 'windows 10', 'install fest', 'live usb', 'codecs', 'dual boot'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Installation Linux'],
    criteresArret: {
      repare: 'Linux Mint installé, Wi-Fi/son/imprimante testés, fichiers restaurés et prise en main expliquée.',
      pieceACommander: 'SSD ou adaptateur Wi-Fi USB si matériel interne incompatible.',
      boutiqueInsertech: 'Invitation à l’Install Fest Linux ou atelier Insertech.',
      irreparable: 'Matériel trop endommagé (carte mère/écran HS) ou logiciel Windows absolument indispensable sans alternative.'
    },
    etapes: [
      {
        titre: 'Valider les usages et sauvegarder les données',
        lignes: [
          DONNEES,
          'Vérifier les besoins réels du participant (navigation, courriel, LibreOffice, photos, banque en ligne) et expliquer qu’un .exe Windows ne s’installe pas nativement.',
          'Sauvegarder Bureau, Documents, Images, Téléchargements et favoris navigateur sur disque externe.'
        ]
      },
      {
        titre: 'Démarrer en session Live USB et tester tout le matériel',
        lignes: [
          'Entrer dans le Boot Menu (F12, F9, Échap, F8), démarrer sur la clé Ventoy > Linux Mint.',
          '!Si le PC utilise Intel RST/RAID dans le BIOS, Linux ne verra pas le SSD : passer SATA Operation sur AHCI (attention si dual-boot Windows).',
          'Tester Wi-Fi, son, pavé tactile, webcam et touches luminosité dans la session Live.'
        ],
        detail:
          'Si le portable a <= 4 Go de RAM ou un processeur Celeron/Pentium ancien, choisir Linux Mint XFCE plutôt que Cinnamon pour une fluidité maximale.'
      },
      {
        titre: 'Installer et finaliser avec le participant',
        lignes: [
          'Lancer « Install Linux Mint », cocher les codecs multimédias, et laisser le participant choisir son mot de passe simple.',
          'Lancer Gestionnaire de mises à jour + Gestionnaire de pilotes, puis restaurer les fichiers personnels.'
        ],
        commandes: [
          cmd('mint-post', 'linux', 'Mettre à jour système et vérifier pilotes', 'sudo apt update && sudo apt upgrade -y', 'Applique les dernières mises à jour de sécurité après installation.', 'modification')
        ]
      }
    ]
  },
  {
    id: 'linux-grub-demarrage',
    titre: 'GRUB cassé, « grub rescue> » ou Windows a écrasé le démarrage Linux',
    appareil: 'PC ou portable Linux / Dual-boot',
    categories: ['laptop', 'pc_tour'],
    os: ['linux', 'windows'],
    domaines: ['linux', 'lenteur_os'],
    difficulte: 'Moyen',
    duree: '20 - 50 min',
    intro:
      'Après une mise à jour Windows ou un mauvais ordre UEFI, le PC affiche `grub rescue>`, `Minimal BASH-like` ou démarre directement sur Windows sans menu. On répare GRUB depuis une clé Live USB en chroot ou avec Boot-Repair.',
    outils: ['Clé USB Live Linux (Ubuntu / Mint)'],
    pieces: [],
    recherche: 'repair GRUB Linux Live USB',
    motsCles: ['grub', 'grub rescue', 'initramfs', 'dual boot', 'uefi', 'chroot', 'boot-repair'],
    actionsSuggerees: ['Installation Linux', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Menu GRUB affiché normalement au démarrage et accès aux systèmes présents.',
      pieceACommander: 'SSD si la partition /boot ou EFI est corrompue par défaillance disque.',
      boutiqueInsertech: 'Réparation dual-boot ou migration complète en atelier.',
      irreparable: 'Partition racine effacée accidentellement (basculer sur récupération de données TestDisk).'
    },
    etapes: [
      {
        titre: 'Vérifier d’abord l’ordre de démarrage dans le BIOS UEFI',
        lignes: [
          'Souvent GRUB n’est pas cassé : Windows Update a juste remis « Windows Boot Manager » en premier.',
          'Entrer dans le BIOS > Boot Order et remonter « ubuntu » / « linuxmint » au-dessus de Windows.'
        ]
      },
      {
        titre: 'Identifier les partitions Linux et EFI depuis le Live USB',
        lignes: [
          'Démarrer sur le Live USB et repérer la partition racine ext4 (ex. `/dev/nvme0n1p5` ou `/dev/sda2`) et la partition EFI FAT32 (ex. `/dev/sda1`).',
          '!Vérifier deux fois les noms de partitions avec `lsblk -f` avant de monter ou d’installer GRUB.'
        ],
        commandes: [
          cmd('grub-lsblk', 'linux', 'Repérer partition racine (ext4) et EFI (vfat)', 'lsblk -f', 'Affiche UUID, système de fichiers et taille de chaque partition.', 'lecture')
        ]
      },
      {
        titre: 'Réinstaller GRUB en chroot UEFI (adapter sda2 et sda1)',
        lignes: [
          'Monter la racine sur `/mnt`, puis la partition EFI sur `/mnt/boot/efi`, lier `/dev`, `/proc`, `/sys` et `/run` (pour efivars).',
          'Exécuter `grub-install` et `update-grub` à l’intérieur du chroot, puis démonter et redémarrer.'
        ],
        detail:
          'Si le terminal est coincé sur `(initramfs)` au démarrage au lieu de `grub rescue>`, ce n’est pas GRUB : c’est le système de fichiers racine qui demande un `fsck -y /dev/sdXY` depuis `(initramfs)` ou le Live USB.',
        commandes: [
          cmd('grub-chroot', 'linux', 'Réparer GRUB UEFI via chroot (adapter sdX)', 'sudo mount /dev/sda2 /mnt && sudo mount /dev/sda1 /mnt/boot/efi && for d in dev proc sys run; do sudo mount --bind /$d /mnt/$d; done && sudo chroot /mnt bash -c "grub-install && update-grub"', 'Réinstalle les entrées UEFI et régénère le menu GRUB avec détection Windows/Linux.', 'modification')
        ]
      }
    ]
  },
  {
    id: 'linux-lent-disque',
    titre: 'Linux lent ou disque racine plein : noyaux, journaux, caches et swap',
    appareil: 'PC ou portable Linux',
    categories: ['laptop', 'pc_tour'],
    os: ['linux'],
    domaines: ['lenteur_os', 'linux'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Écran noir après connexion, mises à jour bloquées par manque d’espace ou `/boot` saturé par d’anciens noyaux : quelques commandes ciblées libèrent plusieurs gigaoctets sans risque pour les documents personnels.',
    outils: ['Terminal Linux ou Live USB'],
    pieces: ['SSD / RAM si matériel limitant'],
    recherche: 'Linux disk full cleanup slow',
    motsCles: ['linux lent', 'disque plein', 'df -h', 'autoremove', 'journalctl', 'timeshift', 'swap'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Partition racine et /boot avec > 15 % d’espace libre, session graphique fluide.',
      pieceACommander: 'SSD ou RAM supplémentaire si swap intensif sur HDD.',
      boutiqueInsertech: 'Remplacement disque ou extension partition en atelier.',
      irreparable: 'Erreurs E/S disque matérielles dans dmesg.'
    },
    etapes: [
      {
        titre: 'Mesurer l’occupation disque, la RAM et les gros dossiers',
        lignes: [
          DONNEES,
          'Vérifier `df -h` : si `/` ou `/boot` est à 100 %, l’environnement graphique refuse parfois d’ouvrir la session.',
          'Vérifier `free -h` et `timeshift` (des instantanés automatiques remplissent souvent tout le disque !).'
        ],
        commandes: [
          cmd('lin-df-free', 'linux', 'Contrôler disques et mémoire', 'df -h && free -h', 'Repère immédiatement une partition à 100 % ou une RAM saturée.', 'lecture'),
          cmd('lin-big-dirs', 'linux', 'Trouver les plus gros dossiers système', 'sudo du -xhd1 / /var /home 2>/dev/null | sort -hr | head -n 15', 'Identifie si /var/log, /timeshift ou ~/.cache occupe tout l’espace.', 'lecture')
        ]
      },
      {
        titre: 'Nettoyer anciens noyaux, cache APT et journaux',
        lignes: [
          '!Ne jamais supprimer manuellement des fichiers dans `/boot` : utiliser `apt autoremove --purge` (ou libérer 100 Mo de journaux avant si apt bloque).',
          'Réduire la taille des journaux systemd à 100 Mo max.'
        ],
        commandes: [
          cmd('lin-clean-apt', 'linux', 'Purger anciens noyaux et paquets orphelins', 'sudo journalctl --vacuum-size=100M && sudo apt autoremove --purge -y && sudo apt clean', 'Libère souvent 1 à 5 Go en toute sécurité.', 'modification')
        ]
      },
      {
        titre: 'Alléger les services ou applications lourdes',
        lignes: [
          'Vérifier les processus gourmands (`top` ou `htop`) et désactiver les applications inutiles dans « Applications au démarrage ».',
          'Vérifier la santé SMART du disque dans `gnome-disks`.'
        ]
      }
    ]
  },
  {
    id: 'linux-wifi-pilotes',
    titre: 'Wi-Fi, Bluetooth ou carte graphique sous Linux : rfkill et pilotes propriétaires',
    appareil: 'PC ou portable Linux',
    categories: ['laptop', 'pc_tour'],
    os: ['linux'],
    domaines: ['wifi', 'linux'],
    difficulte: 'Moyen',
    duree: '20 - 45 min',
    intro:
      'Puces Broadcom, certains Realtek récents ou cartes NVIDIA figées : sous Linux, Secure Boot ou un module noyau manquant bloquent souvent le pilote propriétaire tant qu’on ne passe pas par câble Ethernet ou partage USB.',
    outils: ['Câble Ethernet ou partage de connexion USB téléphone', 'Clé USB Live Linux'],
    pieces: ['Clé Wi-Fi USB compatible noyau Linux (Atheros/Intel/Realtek supporté)'],
    recherche: 'Linux wifi driver Broadcom Realtek',
    motsCles: ['wifi linux', 'broadcom', 'realtek', 'rfkill', 'secure boot', 'nvidia', 'ubuntu-drivers'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Wi-Fi et Bluetooth détectent et se connectent après redémarrage.',
      pieceACommander: 'Carte M.2 Intel (ex. AX200) ou clé Wi-Fi USB Linux native si puce non supportée.',
      boutiqueInsertech: 'Dongle Wi-Fi compatible Linux disponible en boutique.',
      irreparable: 'Carte Wi-Fi absente de `lspci`/`lsusb` et port M.2 HS.'
    },
    etapes: [
      {
        titre: 'Diagnostiquer blocage rfkill et puce exacte',
        lignes: [
          'Vérifier si la carte est vue par le bus PCI/USB et quel pilote noyau (`Kernel driver in use`) est chargé.',
          'Si `Hard blocked: yes`, appuyer sur la touche avion/Wi-Fi ou vérifier le BIOS.'
        ],
        commandes: [
          cmd('lin-net-id', 'linux', 'Identifier carte Wi-Fi et pilote actif', 'rfkill list && lspci -nnk | grep -iA3 -E "network|wireless" && lsusb', 'Donne l’ID exact [xxxx:yyyy] de la puce Wi-Fi/Bluetooth.', 'lecture')
        ]
      },
      {
        titre: 'Installer le pilote propriétaire via partage USB ou Ethernet',
        lignes: [
          '!Si Secure Boot est activé, les pilotes tiers DKMS/Broadcom/NVIDIA ne se chargent pas sans signature MOK : désactiver Secure Boot dans le BIOS ou valider l’écran bleu MOK au redémarrage.',
          'Connecter temporairement Internet par câble Ethernet ou partage USB de téléphone puis lancer le Gestionnaire de pilotes.'
        ],
        commandes: [
          cmd('lin-drivers', 'linux', 'Installer pilotes recommandés (Ubuntu/Mint)', 'sudo ubuntu-drivers install', 'Installe automatiquement les pilotes propriétaires manquants (Broadcom, NVIDIA…).', 'modification')
        ]
      },
      {
        titre: 'Redémarrer et confirmer la reconnexion automatique',
        lignes: [
          'Débrancher le câble de secours et vérifier que le Wi-Fi se connecte après redémarrage.',
          'Pour un vieux portable Broadcom sans pilote disponible, tester un dongle Wi-Fi USB compatible.'
        ]
      }
    ]
  },
  {
    id: 'linux-fichiers-fsck',
    titre: 'Linux bloque en lecture seule ou partition Windows verrouillée : fsck et ntfsfix',
    appareil: 'PC ou portable Linux',
    categories: ['laptop', 'pc_tour'],
    os: ['linux'],
    domaines: ['linux', 'lenteur_os'],
    difficulte: 'Moyen',
    duree: '20 - 45 min',
    intro:
      'Prompt `(initramfs)`, disque monté en lecture seule ou refus de monter une partition Windows NTFS : c’est généralement un système de fichiers non démonté proprement ou le Démarrage rapide Windows resté actif.',
    outils: ['Clé USB Live Linux'],
    pieces: ['SSD si erreurs matérielles SMART'],
    recherche: 'Linux initramfs fsck repair',
    motsCles: ['initramfs', 'fsck', 'read-only', 'ntfsfix', 'fast startup', 'ext4', 'montage'],
    actionsSuggerees: ['Sauvegarde / transfert de données', 'Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Partition montée proprement en lecture/écriture et démarrage Linux normal.',
      pieceACommander: 'SSD neuf si `dmesg` montre des `I/O error` / `blk_update_request`.',
      boutiqueInsertech: 'Clonage `ddrescue` et remplacement disque en atelier.',
      irreparable: 'Disque physiquement défectueux sans sauvegarde possible.'
    },
    etapes: [
      {
        titre: 'Vérifier les erreurs disque matérielles avant de réparer',
        lignes: [
          DONNEES,
          '!Si le disque affiche des `I/O error` dans `dmesg`, ne pas lancer `fsck -y` : cloner d’abord avec `ddrescue`.',
          'Vérifier l’état SMART via `smartctl` ou Disques.'
        ],
        commandes: [
          cmd('fs-dmesg', 'linux', 'Vérifier erreurs matérielles noyau', 'dmesg -T | grep -iE "error|ext4|nvme|ata" | tail -n 25', 'Distingue corruption logique vs panne matérielle du disque.', 'lecture')
        ]
      },
      {
        titre: 'Réparer une partition ext4 non montée (fsck)',
        lignes: [
          '!Ne jamais exécuter `fsck` sur une partition actuellement montée en lecture/écriture : démarrer sur le Live USB ou depuis `(initramfs)`.',
          'Lancer `fsck -f` sur la partition cible et confirmer les réparations.'
        ],
        commandes: [
          cmd('fs-fsck', 'linux', 'Réparer partition ext4 démontée (adapter sdX)', 'sudo fsck -f -y /dev/sda2', 'Corrige les inodes et le journal ext4 après coupure de courant.', 'modification')
        ]
      },
      {
        titre: 'Débloquer un disque Windows NTFS bloqué en lecture seule',
        lignes: [
          'Si Windows était en veille prolongée / Démarrage rapide, monter de préférence en lecture seule pour copier les fichiers.',
          'Uniquement si Windows ne démarre plus et qu’il faut réparer le flag sale NTFS : utiliser `ntfsfix` après sauvegarde.'
        ],
        commandes: [
          cmd('fs-ntfsfix', 'linux', 'Nettoyer flag sale NTFS (démonté)', 'sudo ntfsfix /dev/sda3', 'Réinitialise le journal NTFS quand Windows n’a pas fermé proprement.', 'modification')
        ]
      }
    ]
  },
  {
    id: 'linux-imprimante-audio',
    titre: 'Imprimante, scanner ou son muet sous Linux : CUPS, SANE et PipeWire',
    appareil: 'PC ou portable Linux',
    categories: ['laptop', 'pc_tour'],
    os: ['linux'],
    domaines: ['linux', 'clavier_ports'],
    difficulte: 'Facile',
    duree: '15 - 35 min',
    intro:
      'Beaucoup d’imprimantes modernes fonctionnent sans pilote sous Linux (IPP Everywhere / AirPrint), mais certaines Canon, Brother ou HP demandent le paquet constructeur, le groupe `lp`/`scanner` ou un redémarrage PipeWire/PulseAudio.',
    outils: ['Câble USB imprimante / accès réseau local'],
    pieces: [],
    recherche: 'Linux printer CUPS audio PipeWire fix',
    motsCles: ['imprimante', 'scanner', 'cups', 'hplip', 'pipewire', 'pulseaudio', 'son', 'dummy output'],
    actionsSuggerees: ['Nettoyage logiciels / mises à jour'],
    criteresArret: {
      repare: 'Page de test imprimée ou sortie audio fonctionnelle sur haut-parleurs et casque.',
      pieceACommander: 'Aucune.',
      boutiqueInsertech: 'Accompagnement en atelier ou Install Fest.',
      irreparable: 'Périphérique propriétaire ancien sans aucun pilote Linux ni support IPP.'
    },
    etapes: [
      {
        titre: 'Vérifier le service CUPS et l’ajout d’imprimante sans pilote',
        lignes: [
          'Tester d’abord en USB ou sur le même réseau Wi-Fi : privilégier la détection « Driverless / IPP ».',
          'Pour les imprimantes HP, installer `hplip` ; pour Brother/Canon, vérifier l’outil de configuration.'
        ],
        commandes: [
          cmd('lin-cups-status', 'linux', 'Vérifier imprimantes et files CUPS', 'lpstat -p -d && lsusb | grep -iE "print|hp|canon|epson|brother"', 'Affiche l’état de la file et si l’imprimante USB est reconnue.', 'lecture')
        ]
      },
      {
        titre: 'Résoudre « Sortie factice / Dummy Output » pour l’audio',
        lignes: [
          '!Ne pas modifier de fichiers `/etc/modprobe.d` sans noter la valeur précédente.',
          'Vérifier dans `alsamixer` qu’aucun canal (Master, Speaker, Headphone) n’est coupé `[MM]`.'
        ],
        commandes: [
          cmd('lin-audio-restart', 'linux', 'Redémarrer la pile audio utilisateur', 'systemctl --user restart pipewire pipewire-pulse wireplumber 2>/dev/null || pulseaudio -k', 'Relance le serveur audio sans redémarrer l’ordinateur.', 'modification')
        ]
      },
      {
        titre: 'Tester avec le participant',
        lignes: [
          'Imprimer une page de test ou lire un fichier audio local et vérifier les touches volume.'
        ]
      }
    ]
  },
  {
    id: 'linux-ventoy-live',
    titre: 'Utiliser la clé Ventoy d’atelier (Linux Live, Rescuezilla, MemTest86)',
    appareil: 'Clé USB d’atelier & PC/Mac cible',
    categories: ['laptop', 'pc_tour'],
    os: ['linux', 'windows', 'mac'],
    domaines: ['linux', 'lenteur_os'],
    difficulte: 'Très facile',
    duree: '10 - 25 min',
    intro:
      'La clé Ventoy permet de démarrer sans rien installer sur Linux Mint, Rescuezilla (clonage), GParted ou MemTest86 afin d’isoler en 3 minutes une panne matérielle d’un problème Windows.',
    outils: ['Clé USB Ventoy d’atelier'],
    pieces: [],
    recherche: 'Ventoy boot USB troubleshooting',
    motsCles: ['ventoy', 'live usb', 'rescuezilla', 'memtest86', 'gparted', 'isolation'],
    actionsSuggerees: ['Diagnostic partagé avec le visiteur'],
    criteresArret: {
      repare: 'Session Live démarrée et panne isolée (matériel vs OS du disque).',
      pieceACommander: 'Selon test Live (ex. si le Wi-Fi et la fluidité reviennent en Live, le matériel est sain !).',
      boutiqueInsertech: 'Orientation vers Install Fest ou atelier selon le diagnostic.',
      irreparable: 'Le PC plante ou fige même en session Live USB après test RAM (panne carte mère/CPU).'
    },
    etapes: [
      {
        titre: 'Démarrer sur Ventoy selon le BIOS',
        lignes: [
          'Brancher la clé Ventoy, allumer et tapoter la touche Boot Menu du fabricant (F12, F9, Échap, F8).',
          '!Si le BIOS affiche « Security Boot Fail » ou refuse Ventoy, désactiver temporairement Secure Boot (ou inscrire la clé MOK Ventoy).'
        ],
        detail:
          'Sur certains portables récents, le clavier intégré ne répond dans le menu GRUB/Ventoy qu’après 2 secondes, ou nécessite un clavier USB externe.'
      },
      {
        titre: 'Choisir le bon outil sur le menu Ventoy',
        lignes: [
          'Test complet sans risque (Wi-Fi, écran, son, lenteur, sauvegarde) -> **Linux Mint Live**.',
          'Clonage SSD -> **Rescuezilla**.',
          'Erreurs mémoire / écrans bleus RAM -> **MemTest86** (1 passe complète ~20 min).'
        ]
      },
      {
        titre: 'Remettre les réglages BIOS si modifiés',
        lignes: [
          'Une fois le diagnostic terminé, penser à réactiver Secure Boot si Windows 11 est conservé (obligatoire pour BitLocker/certains logiciels).'
        ]
      }
    ]
  }
];
