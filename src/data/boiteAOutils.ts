import type { GuideCommand, RepairTicket } from '../types';
import { normalizeSearchText } from '../utils/encyclopedieSearch';

export interface BiosKeyEntry {
  id: string;
  brand: string;
  aliases: string[];
  biosKey: string;
  bootMenuKey: string;
  recoveryKey: string;
  notes: string;
  guideId?: string;
}

export interface ToolboxCommandEntry extends GuideCommand {
  category: string;
  guideId?: string;
}

export interface ErrorCodeEntry {
  id: string;
  code: string;
  os: 'windows' | 'linux' | 'mac' | 'hardware';
  title: string;
  meaning: string;
  firstAction: string;
  guideId?: string;
  keywords: string[];
}

export const BIOS_KEYS_CATALOG: BiosKeyEntry[] = [
  {
    id: 'bios-lenovo-thinkpad',
    brand: 'Lenovo ThinkPad',
    aliases: ['thinkpad', 'lenovo', 'x1', 't480', 't490', 't14', 'l14', 'e14'],
    biosKey: 'F1 (ou Entrée puis F1)',
    bootMenuKey: 'F12',
    recoveryKey: 'F11 (ou trou Novo)',
    notes: 'Si Démarrage rapide actif, maintenir Maj au redémarrage ou appuyer au bip sur Entrée.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-lenovo-ideapad',
    brand: 'Lenovo IdeaPad / Yoga / Legion',
    aliases: ['ideapad', 'yoga', 'legion', 'lenovo'],
    biosKey: 'F2 ou Fn + F2 (ou bouton Novo)',
    bootMenuKey: 'F12 ou Fn + F12',
    recoveryKey: 'Trou Novo (trombone PC éteint)',
    notes: 'Le minuscule trou avec flèche courbée sur le côté droit/gauche ouvre directement le menu BIOS/Boot.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-dell',
    brand: 'Dell (Latitude, XPS, Inspiron, OptiPlex)',
    aliases: ['dell', 'latitude', 'xps', 'inspiron', 'vostro', 'optiplex', 'precision'],
    biosKey: 'F2',
    bootMenuKey: 'F12',
    recoveryKey: 'F12 -> SupportAssist OS Recovery',
    notes: 'Tapoter F12 dès le logo Dell donne accès au Boot Menu ET aux diagnostics matériel intégrés (ePSA).',
    guideId: 'local-win-bsod'
  },
  {
    id: 'bios-hp',
    brand: 'HP (ProBook, EliteBook, Pavilion, Envy)',
    aliases: ['hp', 'hewlett', 'probook', 'elitebook', 'pavilion', 'envy', 'victus', 'omen', 'compaq'],
    biosKey: 'F10 (ou Échap puis F10)',
    bootMenuKey: 'F9 (ou Échap puis F9)',
    recoveryKey: 'F11 (F2 pour HP PC Diagnostics)',
    notes: 'Appuyer sur Échap chaque seconde au démarrage affiche le menu complet (F1 Info, F2 Diag, F9 Boot, F10 BIOS).',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-asus',
    brand: 'ASUS (ZenBook, VivoBook, ROG, TUF)',
    aliases: ['asus', 'zenbook', 'vivobook', 'rog', 'tuf', 'expertbook'],
    biosKey: 'F2 (ou Suppr sur PC tour)',
    bootMenuKey: 'Échap (ou F8 sur PC tour)',
    recoveryKey: 'F9 ou WinRE',
    notes: 'Sur certains VivoBook récents, maintenir F2 avant d’appuyer sur Power facilite l’entrée.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-acer',
    brand: 'Acer (Aspire, Swift, Nitro, TravelMate)',
    aliases: ['acer', 'aspire', 'swift', 'nitro', 'predator', 'travelmate'],
    biosKey: 'F2 (ou Suppr)',
    bootMenuKey: 'F12 (parfois à activer dans BIOS)',
    recoveryKey: 'Alt + F10 au logo Acer',
    notes: 'Si F12 ne répond pas, entrer dans le BIOS (F2) -> Main -> activer F12 Boot Menu.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-msi',
    brand: 'MSI (Modern, Prestige, Katana, Cartes mères)',
    aliases: ['msi', 'katana', 'modern', 'prestige', 'stealth', 'gf63'],
    biosKey: 'Suppr (Del)',
    bootMenuKey: 'F11',
    recoveryKey: 'F3 au démarrage',
    notes: 'F11 ouvre immédiatement le choix de clé USB UEFI sans toucher au BIOS.',
    guideId: 'local-linux-ventoy-live'
  },
  {
    id: 'bios-apple-intel',
    brand: 'Apple Mac (Intel — avant 2020)',
    aliases: ['apple', 'macbook', 'imac', 'mac mini', 'mac'],
    biosKey: 'Pas de BIOS : Option/Alt pour Boot Picker',
    bootMenuKey: 'Maintenir Option (Alt)',
    recoveryKey: 'Cmd + R (ou Cmd + Opt + R Internet)',
    notes: 'Maintenir D pour Apple Diagnostics. Cmd + Opt + P + R réinitialise la NVRAM.',
    guideId: 'local-mac-recovery-demarrage'
  },
  {
    id: 'bios-apple-silicon',
    brand: 'Apple Mac (M1 / M2 / M3 / M4)',
    aliases: ['m1', 'm2', 'm3', 'm4', 'silicon', 'macbook air', 'macbook pro'],
    biosKey: 'Maintenir le bouton Power 10 secondes',
    bootMenuKey: 'Maintenir Power -> Options',
    recoveryKey: 'Maintenir Power -> Options -> Réinstaller',
    notes: 'Ne pas relâcher le bouton d’alimentation tant que « Chargement des options de démarrage » n’apparaît pas.',
    guideId: 'local-mac-recovery-demarrage'
  },
  {
    id: 'bios-surface',
    brand: 'Microsoft Surface',
    aliases: ['microsoft', 'surface', 'surface pro', 'surface laptop'],
    biosKey: 'Maintenir Vol + puis appuyer sur Power',
    bootMenuKey: 'Maintenir Vol - puis Power (clé USB)',
    recoveryKey: 'Vol - + Power ou WinRE',
    notes: 'Relâcher Volume + dès que le logo Windows/Surface s’affiche pour entrer dans l’UEFI.',
    guideId: 'local-win-bitlocker'
  },
  {
    id: 'bios-samsung',
    brand: 'Samsung (Galaxy Book, Notebook)',
    aliases: ['samsung', 'galaxy book', 'ativ'],
    biosKey: 'F2 (ou F10)',
    bootMenuKey: 'F10 (ou Échap)',
    recoveryKey: 'F4 au démarrage',
    notes: 'Sur certains modèles, maintenir Fn + F2 si les touches multimédias sont inversées.',
    guideId: 'local-linux-ventoy-live'
  },
  {
    id: 'bios-toshiba',
    brand: 'Toshiba / Dynabook',
    aliases: ['toshiba', 'dynabook', 'satellite', 'portege', 'tecra'],
    biosKey: 'F2',
    bootMenuKey: 'F12',
    recoveryKey: 'Maintenir 0 (zéro) + Power',
    notes: 'Sur anciens Satellite, F2 entre dans le Setup et F12 lance le menu de démarrage.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-framework',
    brand: 'Framework Laptop',
    aliases: ['framework'],
    biosKey: 'F2 (ou F12 pour Boot Menu)',
    bootMenuKey: 'F12',
    recoveryKey: 'Clé USB Live / WinRE',
    notes: 'Très documenté : carte mère dotée d’un interrupteur mécanique d’ouverture du châssis.',
    guideId: 'local-linux-ventoy-live'
  },
  {
    id: 'bios-huawei',
    brand: 'Huawei / Honor (MateBook)',
    aliases: ['huawei', 'honor', 'matebook', 'magicbook'],
    biosKey: 'F2',
    bootMenuKey: 'F12',
    recoveryKey: 'F10 (restauration usine)',
    notes: 'Appuyer de manière répétée immédiatement après l’appui sur le bouton d’alimentation.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-fujitsu',
    brand: 'Fujitsu (Lifebook, Esprimo)',
    aliases: ['fujitsu', 'lifebook', 'esprimo'],
    biosKey: 'F2',
    bootMenuKey: 'F12',
    recoveryKey: 'F8 / WinRE',
    notes: 'Standard entreprise fiable : F12 fonctionne sur presque toute la gamme.',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'bios-sony',
    brand: 'Sony VAIO',
    aliases: ['sony', 'vaio'],
    biosKey: 'Bouton ASSIST (PC éteint) ou F2',
    bootMenuKey: 'F11 ou bouton ASSIST',
    recoveryKey: 'Bouton ASSIST -> Démarrer depuis USB',
    notes: 'Sur les anciens VAIO Windows 7/8, seul le bouton dédié ASSIST PC éteint donne un accès fiable.',
    guideId: 'local-linux-ventoy-live'
  },
  {
    id: 'bios-pc-tour',
    brand: 'PC tour assemblés (ASUS / Gigabyte / ASRock)',
    aliases: ['gigabyte', 'aorus', 'asrock', 'tour', 'desktop', 'biostar'],
    biosKey: 'Suppr (Del) ou F2',
    bootMenuKey: 'F12 (Gigabyte) / F8 (ASUS) / F11 (ASRock/MSI)',
    recoveryKey: 'WinRE / Clé USB',
    notes: 'En cas de démarrage Ultra-Fast bloquant le clavier USB, débrancher le disque SSD ou utiliser Clear CMOS.',
    guideId: 'local-tour-cmos-bios'
  }
];

export function findBiosEntryForTicket(ticket: RepairTicket): BiosKeyEntry | null {
  const brand = normalizeSearchText(String(ticket.extraData?.brand || ''));
  const model = normalizeSearchText(String(ticket.extraData?.model || ''));
  const combined = `${brand} ${model}`.trim();
  if (!combined) return null;

  // Priorité aux correspondances spécifiques (ex. ThinkPad avant Lenovo générique)
  for (const entry of BIOS_KEYS_CATALOG) {
    for (const alias of entry.aliases) {
      if (combined.includes(normalizeSearchText(alias))) {
        return entry;
      }
    }
  }
  return null;
}

export const QUICK_COMMANDS_CATALOG: ToolboxCommandEntry[] = [
  // WINDOWS — Réseau & Système
  {
    id: 'cmd-win-ipconfig',
    os: 'windows',
    category: 'Réseau Windows',
    label: 'Voir l’adresse IP, passerelle et DNS complets',
    command: 'ipconfig /all',
    explanation: 'Affiche toutes les cartes réseau, adresses MAC et serveurs DNS actifs.',
    risk: 'lecture',
    guideId: 'local-reseau-windows-pile'
  },
  {
    id: 'cmd-win-flushdns',
    os: 'windows',
    category: 'Réseau Windows',
    label: 'Vider le cache DNS Windows',
    command: 'ipconfig /flushdns',
    explanation: 'À faire si un site ne résout pas alors que le ping vers 1.1.1.1 répond.',
    risk: 'modification',
    guideId: 'local-reseau-windows-pile'
  },
  {
    id: 'cmd-win-winsock',
    os: 'windows',
    category: 'Réseau Windows',
    label: 'Réinitialiser la pile réseau Winsock + IP',
    command: 'netsh winsock reset && netsh int ip reset',
    explanation: 'Répare une connexion bloquée après malware ou VPN cassé. Redémarrer ensuite.',
    risk: 'modification',
    guideId: 'local-reseau-windows-pile'
  },
  {
    id: 'cmd-win-wlan-report',
    os: 'windows',
    category: 'Réseau Windows',
    label: 'Générer le rapport d’historique Wi-Fi',
    command: 'netsh wlan show wlanreport',
    explanation: 'Crée un diagnostic complet des coupures Wi-Fi des 3 derniers jours.',
    risk: 'lecture',
    guideId: 'local-reseau-windows-pile'
  },
  {
    id: 'cmd-win-sfc',
    os: 'windows',
    category: 'Réparation Windows',
    label: 'Vérifier et réparer les fichiers système',
    command: 'sfc /scannow',
    explanation: 'Analyse l’intégrité des fichiers Windows protégés (nécessite Invite en administrateur).',
    risk: 'modification',
    guideId: 'local-win-bsod'
  },
  {
    id: 'cmd-win-dism',
    os: 'windows',
    category: 'Réparation Windows',
    label: 'Réparer l’image Windows (DISM)',
    command: 'DISM /Online /Cleanup-Image /RestoreHealth',
    explanation: 'Répare le magasin système avant de relancer sfc /scannow.',
    risk: 'modification',
    guideId: 'local-win-bsod'
  },
  {
    id: 'cmd-win-chkdsk',
    os: 'windows',
    category: 'Disque Windows',
    label: 'Scanner le lecteur C: sans écriture (lecture seule)',
    command: 'chkdsk C:',
    explanation: 'Vérifie la santé NTFS sans modifier le disque. Ne jamais lancer /r sur un disque mourant !',
    risk: 'lecture',
    guideId: 'local-clonage-ddrescue'
  },
  {
    id: 'cmd-win-chkdsk-f',
    os: 'windows',
    category: 'Disque Windows',
    label: 'Planifier la réparation NTFS au prochain démarrage',
    command: 'chkdsk C: /f',
    explanation: 'Uniquement sur SSD/disque sain selon SMART. Répare le système de fichiers.',
    risk: 'modification',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'cmd-win-bcdboot',
    os: 'windows',
    category: 'Démarrage Windows',
    label: 'Reconstruire les fichiers de démarrage UEFI',
    command: 'bcdboot C:\\Windows /l fr-FR',
    explanation: 'Depuis WinRE : recrée la partition de démarrage EFI pointant vers C:\\Windows.',
    risk: 'modification',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'cmd-win-listvol',
    os: 'windows',
    category: 'Disque Windows',
    label: 'Lister les disques et volumes dans DiskPart',
    command: 'echo list volume | diskpart',
    explanation: 'Identifie les lettres de lecteurs réelles sous WinRE (parfois D: ou E: au lieu de C:).',
    risk: 'lecture',
    guideId: 'local-win-winre-demarrage'
  },
  {
    id: 'cmd-win-battery',
    os: 'windows',
    category: 'Matériel Windows',
    label: 'Générer le rapport de santé batterie',
    command: 'powercfg /batteryreport /output %USERPROFILE%\\Desktop\\battery.html',
    explanation: 'Compare la capacité d’usine à la capacité actuelle et compte les cycles de charge.',
    risk: 'lecture',
    guideId: 'local-portable-batterie-usure'
  },
  {
    id: 'cmd-win-sleepstudy',
    os: 'windows',
    category: 'Matériel Windows',
    label: 'Vérifier quel périphérique réveille ou bloque le PC',
    command: 'powercfg /lastwake && powercfg /requests',
    explanation: 'Diagnostique un portable qui ne se met plus en veille ou se vide la nuit.',
    risk: 'lecture',
    guideId: 'local-portable-batterie-usure'
  },
  {
    id: 'cmd-win-smart-ps',
    os: 'windows',
    category: 'Disque Windows',
    label: 'Lire la santé SMART des disques (PowerShell)',
    command: 'Get-PhysicalDisk | Format-Table FriendlyName, MediaType, HealthStatus, OperationalStatus',
    explanation: 'Donne immédiatement l’état Healthy ou Warning des SSD et disques durs.',
    risk: 'lecture',
    guideId: 'local-diag-smart-disque'
  },
  {
    id: 'cmd-win-bitlocker-status',
    os: 'windows',
    category: 'Chiffrement Windows',
    label: 'Vérifier l’état BitLocker des lecteurs',
    command: 'manage-bde -status',
    explanation: 'Indique si C: ou D: est chiffré, verrouillé et quel protecteur est actif.',
    risk: 'lecture',
    guideId: 'local-win-bitlocker'
  },
  {
    id: 'cmd-win-bitlocker-unlock',
    os: 'windows',
    category: 'Chiffrement Windows',
    label: 'Déverrouiller un disque BitLocker avec clé 48 chiffres',
    command: 'manage-bde -unlock C: -RecoveryPassword XXXXXX-XXXXXX-...',
    explanation: 'Permet de déverrouiller C: depuis l’invite WinRE avec la clé du compte Microsoft.',
    risk: 'modification',
    guideId: 'local-win-bitlocker'
  },
  {
    id: 'cmd-win-event-critical',
    os: 'windows',
    category: 'Réparation Windows',
    label: 'Afficher les 10 dernières erreurs critiques système',
    command: 'wevtutil qe System /q:"*[System[(Level=1 or Level=2)]]" /c:10 /rd:true /f:text',
    explanation: 'Permet de repérer Kernel-Power, erreurs disque (disk/ntfs) ou crash pilote.',
    risk: 'lecture',
    guideId: 'local-win-bsod'
  },
  {
    id: 'cmd-win-wu-reset',
    os: 'windows',
    category: 'Réparation Windows',
    label: 'Arrêter Windows Update pour vider le cache',
    command: 'net stop wuauserv && net stop bits && ren C:\\Windows\\SoftwareDistribution SoftwareDistribution.old && net start wuauserv',
    explanation: 'Débloque les mises à jour Windows bloquées à un pourcentage fixe.',
    risk: 'modification',
    guideId: 'local-win-update-bloque'
  },
  {
    id: 'cmd-win-defender-scan',
    os: 'windows',
    category: 'Sécurité Windows',
    label: 'Lancer une analyse rapide Windows Defender',
    command: '"%ProgramFiles%\\Windows Defender\\MpCmdRun.exe" -Scan -ScanType 1',
    explanation: 'Utile si l’interface Paramètres Sécurité ne s’ouvre plus à cause d’un malware.',
    risk: 'lecture',
    guideId: 'local-win-malwares'
  },
  {
    id: 'cmd-win-robocopy',
    os: 'windows',
    category: 'Données Windows',
    label: 'Copier les documents utilisateur vers disque externe',
    command: 'robocopy C:\\Users\\%USERNAME%\\Documents E:\\Sauvegarde\\Documents /E /R:1 /W:1',
    explanation: 'Beaucoup plus tolérant que l’Explorateur sur un disque lent (/R:1 limite à 1 essai).',
    risk: 'modification',
    guideId: 'local-clonage-ddrescue'
  },
  {
    id: 'cmd-win-firmware-uefi',
    os: 'windows',
    category: 'Démarrage Windows',
    label: 'Redémarrer directement dans le BIOS/UEFI',
    command: 'shutdown /r /fw /t 0',
    explanation: 'Évite de rater la touche F2/F12 quand Windows fonctionne encore.',
    risk: 'modification',
    guideId: 'local-win-winre-demarrage'
  },

  // LINUX
  {
    id: 'cmd-lin-lsblk',
    os: 'linux',
    category: 'Disques Linux',
    label: 'Lister disques, partitions, UUID et points de montage',
    command: 'lsblk -f',
    explanation: 'Vue instantanée des NVMe/SATA, systèmes de fichiers (ext4, ntfs, btrfs) et labels.',
    risk: 'lecture',
    guideId: 'local-linux-mint-installation'
  },
  {
    id: 'cmd-lin-smart',
    os: 'linux',
    category: 'Disques Linux',
    label: 'Vérifier la santé SMART détaillée du disque',
    command: 'sudo smartctl -a /dev/nvme0n1 || sudo smartctl -a /dev/sda',
    explanation: 'Chercher Reallocated_Sector_Ct, Pending_Sector ou Critical Warning NVMe.',
    risk: 'lecture',
    guideId: 'local-diag-smart-disque'
  },
  {
    id: 'cmd-lin-dmesg',
    os: 'linux',
    category: 'Matériel Linux',
    label: 'Afficher les erreurs noyau matériel/disque',
    command: 'sudo dmesg -T --level=err,warn | tail -n 30',
    explanation: 'Révèle les erreurs I/O, firmware manquant (Wi-Fi), throttling CPU ou GPU.',
    risk: 'lecture',
    guideId: 'local-linux-wifi-pilotes'
  },
  {
    id: 'cmd-lin-lspci-net',
    os: 'linux',
    category: 'Matériel Linux',
    label: 'Identifier le modèle exact de carte Wi-Fi et GPU',
    command: 'lspci -nnk | grep -A3 -E "Network|VGA|3D"',
    explanation: 'Montre le chipset exact (ex. Realtek, Broadcom, Intel) et le pilote chargé.',
    risk: 'lecture',
    guideId: 'local-linux-wifi-pilotes'
  },
  {
    id: 'cmd-lin-apt-fix',
    os: 'linux',
    category: 'Paquets Ubuntu / Mint',
    label: 'Réparer les dépendances cassées apt/dpkg',
    command: 'sudo dpkg --configure -a && sudo apt update && sudo apt install -f',
    explanation: 'Débloque une mise à jour interrompue ou un écran noir post-mise à niveau.',
    risk: 'modification',
    guideId: 'local-linux-fichiers-fsck'
  },
  {
    id: 'cmd-lin-grub-chroot',
    os: 'linux',
    category: 'Démarrage GRUB',
    label: 'Monter le système avant chroot (depuis Live USB)',
    command: 'sudo mount /dev/nvme0n1p2 /mnt && sudo mount /dev/nvme0n1p1 /mnt/boot/efi',
    explanation: 'Adapter p1/p2 selon lsblk -f, puis binder /dev /proc /sys pour grub-install.',
    risk: 'modification',
    guideId: 'local-linux-grub-demarrage'
  },
  {
    id: 'cmd-lin-journal-fail',
    os: 'linux',
    category: 'Système Linux',
    label: 'Voir les services systemd en échec',
    command: 'systemctl --failed && journalctl -p 3 -xb --no-pager | head -n 40',
    explanation: 'Identifie le service exact qui bloque le démarrage ou le réseau.',
    risk: 'lecture',
    guideId: 'local-linux-grub-demarrage'
  },
  {
    id: 'cmd-lin-ddrescue',
    os: 'linux',
    category: 'Récupération données',
    label: 'Cloner un disque défaillant avec carte des secteurs (ddrescue)',
    command: 'sudo ddrescue -d -r3 /dev/sdb /mnt/externe/image.img /mnt/externe/rescue.log',
    explanation: 'Passe d’abord sur les zones lisibles avant de réessayer 3 fois les secteurs lents.',
    risk: 'destructif',
    guideId: 'local-clonage-ddrescue'
  },
  {
    id: 'cmd-lin-df',
    os: 'linux',
    category: 'Disques Linux',
    label: 'Vérifier si la partition racine / est pleine à 100 %',
    command: 'df -h / /home && sudo du -sh /var/log/* | sort -hr | head -n 10',
    explanation: 'Un disque plein empêche souvent l’ouverture de session graphique.',
    risk: 'lecture',
    guideId: 'local-linux-grub-demarrage'
  },
  {
    id: 'cmd-lin-firmware-reboot',
    os: 'linux',
    category: 'Démarrage Linux',
    label: 'Redémarrer directement dans le menu UEFI',
    command: 'systemctl reboot --firmware-setup',
    explanation: 'Ouvre le BIOS/UEFI au prochain redémarrage sans tapoter de touche.',
    risk: 'modification',
    guideId: 'local-linux-ventoy-live'
  },

  // MACOS
  {
    id: 'cmd-mac-diskutil',
    os: 'mac',
    category: 'Disques macOS',
    label: 'Lister tous les conteneurs APFS et disques',
    command: 'diskutil list',
    explanation: 'Permet de repérer disk0, disk1 et le volume Macintosh HD - Données.',
    risk: 'lecture',
    guideId: 'local-mac-recovery-demarrage'
  },
  {
    id: 'cmd-mac-firstaid',
    os: 'mac',
    category: 'Disques macOS',
    label: 'Vérifier et réparer un volume APFS (SOS)',
    command: 'diskutil verifyVolume / && diskutil repairVolume /',
    explanation: 'Équivalent terminal du bouton S.O.S. dans Utilitaire de disque.',
    risk: 'modification',
    guideId: 'local-mac-recovery-demarrage'
  },
  {
    id: 'cmd-mac-power',
    os: 'mac',
    category: 'Matériel macOS',
    label: 'Lire le nombre de cycles et état batterie Mac',
    command: 'system_profiler SPPowerDataType | grep -E "Cycle|Condition|Maximum"',
    explanation: 'Affiche l’état Normal / Réparation recommandée et les cycles exacts.',
    risk: 'lecture',
    guideId: 'local-mac-smc-nvram'
  },
  {
    id: 'cmd-mac-resetpassword',
    os: 'mac',
    category: 'Sécurité macOS',
    label: 'Lancer l’assistant de réinitialisation mot de passe (Recovery)',
    command: 'resetpassword',
    explanation: 'À taper dans Terminal depuis le mode Récupération macOS si aucun mot de passe ne passe.',
    risk: 'modification',
    guideId: 'local-win-mot-de-passe'
  },
  {
    id: 'cmd-mac-time',
    os: 'mac',
    category: 'Réparation macOS',
    label: 'Corriger la date du système avant réinstallation macOS',
    command: 'date 120112002026',
    explanation: 'Évite l’erreur « Le fichier d’installation est endommagé » causée par une pile ou date déréglée.',
    risk: 'modification',
    guideId: 'local-mac-recovery-demarrage'
  }
];

export const ERROR_CODES_CATALOG: ErrorCodeEntry[] = [
  // BSOD Windows
  {
    id: 'err-bsod-inaccessible-boot',
    code: 'INACCESSIBLE_BOOT_DEVICE (0x0000007B)',
    os: 'windows',
    title: 'Disque de démarrage inaccessible',
    meaning: 'Windows ne trouve plus la partition système : contrôleur AHCI/RAID (Intel VMD/RST) changé dans le BIOS, SSD déconnecté ou secteur endommagé.',
    firstAction: 'Vérifier dans le BIOS le mode SATA (AHCI vs RAID/VMD), tester le SSD via SMART et lancer bcdboot.',
    guideId: 'local-win-winre-demarrage',
    keywords: ['0x7b', '0x0000007b', 'inaccessible', 'boot', 'vmd', 'ahci', 'raid', 'bsod']
  },
  {
    id: 'err-bsod-critical-process',
    code: 'CRITICAL_PROCESS_DIED (0x000000EF)',
    os: 'windows',
    title: 'Processus critique Windows arrêté',
    meaning: 'Fichiers système corrompus, coupure pendant une mise à jour ou SSD passant en lecture seule.',
    firstAction: 'Vérifier l’espace disque et SMART d’abord, puis DISM + sfc /scannow ou désinstallation de la dernière KB en WinRE.',
    guideId: 'local-win-bsod',
    keywords: ['0xef', '0x000000ef', 'critical', 'process', 'died', 'bsod']
  },
  {
    id: 'err-bsod-bad-system-config',
    code: 'BAD_SYSTEM_CONFIG_INFO (0x00000074)',
    os: 'windows',
    title: 'Registre ou BCD corrompu',
    meaning: 'Ruche de registre SYSTEM/SOFTWARE abîmée ou configuration de démarrage invalide.',
    firstAction: 'Tenter un point de restauration système dans WinRE ou vérifier les barrettes RAM.',
    guideId: 'local-win-bsod',
    keywords: ['0x74', '0x00000074', 'bad_system_config_info', 'registre', 'bsod']
  },
  {
    id: 'err-bsod-memory-mgmt',
    code: 'MEMORY_MANAGEMENT (0x0000001A)',
    os: 'windows',
    title: 'Erreur de gestion mémoire (RAM)',
    meaning: 'Barrette RAM défectueuse, mauvais contact dans le slot ou fichier d’échange sur SSD saturé.',
    firstAction: 'Nettoyer et réinsérer les barrettes, puis tester 1 barrette à la fois avec Memtest86+.',
    guideId: 'local-portable-ram',
    keywords: ['0x1a', '0x0000001a', 'memory', 'management', 'ram', 'memtest', 'bsod']
  },
  {
    id: 'err-bsod-irql',
    code: 'IRQL_NOT_LESS_OR_EQUAL (0x0000000A)',
    os: 'windows',
    title: 'Conflit pilote noyau ou RAM instable',
    meaning: 'Pilote (souvent Wi-Fi, GPU ou antivirus) accédant à une adresse mémoire invalide, ou barrette RAM défaillante.',
    firstAction: 'Démarrer en Mode sans échec, noter le fichier .sys mentionné et mettre à jour/supprimer le pilote fautif.',
    guideId: 'local-win-bsod',
    keywords: ['0x0a', '0x0000000a', 'irql', 'driver', 'pilote', 'bsod']
  },
  {
    id: 'err-bsod-ntfs',
    code: 'NTFS_FILE_SYSTEM (0x00000024)',
    os: 'windows',
    title: 'Erreur système de fichiers NTFS',
    meaning: 'Corruption NTFS ou secteurs instables sur le disque/SSD.',
    firstAction: 'Sauvegarder les données prioritaires depuis Linux Live avant de tenter un chkdsk C: /f.',
    guideId: 'local-diag-smart-disque',
    keywords: ['0x24', 'ntfs', 'file system', 'disque', 'bsod']
  },
  {
    id: 'err-bsod-whea',
    code: 'WHEA_UNCORRECTABLE_ERROR (0x00000124)',
    os: 'windows',
    title: 'Erreur matérielle critique CPU / NVMe / Carte mère',
    meaning: 'Surchauffe CPU sévère, SSD NVMe qui décroche à chaud, alimentation instable ou défaut carte mère.',
    firstAction: 'Contrôler températures, ventilateur, pâte thermique et santé NVMe sous Live USB.',
    guideId: 'local-portable-surchauffe',
    keywords: ['0x124', 'whea', 'uncorrectable', 'nvme', 'cpu', 'surchauffe', 'bsod']
  },
  {
    id: 'err-bsod-kernel-data',
    code: 'KERNEL_DATA_INPAGE_ERROR (0x0000007A)',
    os: 'windows',
    title: 'Lecture disque impossible pour le noyau',
    meaning: 'Secteurs défectueux, câble SATA desserré ou SSD mourant.',
    firstAction: 'Inspecter SMART immédiatement et sauvegarder les données sans attendre.',
    guideId: 'local-diag-smart-disque',
    keywords: ['0x7a', 'kernel_data_inpage', 'sata', 'ssd', 'smart', 'bsod']
  },
  {
    id: 'err-bsod-unexpected-store',
    code: 'UNEXPECTED_STORE_EXCEPTION (0x00000154)',
    os: 'windows',
    title: 'Le stockage ne répond plus',
    meaning: 'SSD NVMe/SATA qui gèle temporairement ou contrôleur SATA/alimentation instable.',
    firstAction: 'Vérifier SMART, resserrer le SSD M.2 et vérifier s’il existe une mise à jour firmware.',
    guideId: 'local-portable-ssd',
    keywords: ['0x154', 'unexpected_store_exception', 'ssd', 'freeze', 'bsod']
  },
  {
    id: 'err-bsod-video-tdr',
    code: 'VIDEO_TDR_FAILURE / nvlddmkm / amdkmdag (0x116)',
    os: 'windows',
    title: 'La carte graphique ne répond plus',
    meaning: 'Pilote GPU corrompu, surchauffe de la puce graphique ou soudure/VRAM fatiguée.',
    firstAction: 'Nettoyer le radiateur GPU, puis réinstaller proprement le pilote graphique en Mode sans échec.',
    guideId: 'local-tour-pas-affichage',
    keywords: ['0x116', 'video_tdr', 'nvlddmkm', 'amdkmdag', 'atikmpag', 'gpu', 'bsod']
  },
  {
    id: 'err-bsod-driver-power',
    code: 'DRIVER_POWER_STATE_FAILURE (0x0000009F)',
    os: 'windows',
    title: 'Périphérique bloqué lors de la veille/extinction',
    meaning: 'Un pilote (Wi-Fi, Bluetooth, GPU secondaire) refuse d’entrer ou de sortir de veille.',
    firstAction: 'Désactiver le démarrage rapide Windows et mettre à jour pilotes chipset/Wi-Fi/GPU.',
    guideId: 'local-reseau-windows-pile',
    keywords: ['0x9f', 'driver_power_state', 'veille', 'bsod']
  },
  {
    id: 'err-bsod-dpc-watchdog',
    code: 'DPC_WATCHDOG_VIOLATION (0x00000133)',
    os: 'windows',
    title: 'Blocage prolongé pilote ou firmware SSD',
    meaning: 'Un pilote matériel ou contrôleur stockage bloque le CPU trop longtemps.',
    firstAction: 'Mettre à jour les pilotes stockage/Wi-Fi et vérifier l’état du SSD.',
    guideId: 'local-win-bsod',
    keywords: ['0x133', 'dpc_watchdog', 'freeze', 'bsod']
  },
  {
    id: 'err-bsod-system-thread',
    code: 'SYSTEM_THREAD_EXCEPTION_NOT_HANDLED (0x0000007E)',
    os: 'windows',
    title: 'Exception pilote au démarrage',
    meaning: 'Pilote tiers incompatible après mise à jour Windows.',
    firstAction: 'Relever le nom du .sys affiché à l’écran et le désactiver en Mode sans échec.',
    guideId: 'local-win-bsod',
    keywords: ['0x7e', 'system_thread', 'pilote', 'bsod']
  },
  {
    id: 'err-bsod-kmode',
    code: 'KMODE_EXCEPTION_NOT_HANDLED (0x0000001E)',
    os: 'windows',
    title: 'Crash noyau (pilote ou RAM)',
    meaning: 'Erreur similaire à 0x7E : pilote défaillant, RAM instable ou surtension.',
    firstAction: 'Tester la RAM, démarrer sans périphériques USB externes et vérifier sfc /scannow.',
    guideId: 'local-portable-ram',
    keywords: ['0x1e', 'kmode', 'exception', 'bsod']
  },
  {
    id: 'err-bsod-page-fault',
    code: 'PAGE_FAULT_IN_NONPAGED_AREA (0x00000050)',
    os: 'windows',
    title: 'Accès mémoire invalide',
    meaning: 'Barrette RAM défectueuse, secteur fichier d’échange corrompu ou antivirus intrusif.',
    firstAction: 'Memtest86+, désinstaller antivirus tiers si récent, vérifier SMART.',
    guideId: 'local-portable-ram',
    keywords: ['0x50', 'page_fault', 'nonpaged', 'ram', 'bsod']
  },
  {
    id: 'err-bsod-system-service',
    code: 'SYSTEM_SERVICE_EXCEPTION (0x0000003B)',
    os: 'windows',
    title: 'Plantation service système / graphique',
    meaning: 'Souvent lié à un pilote vidéo obsolète ou une corruption fichiers Windows.',
    firstAction: 'Exécuter DISM + sfc /scannow et mettre à jour le pilote graphique.',
    guideId: 'local-win-bsod',
    keywords: ['0x3b', 'system_service', 'bsod']
  },

  // Démarrage & BitLocker Windows
  {
    id: 'err-win-bcd-0xc000000f',
    code: '0xc000000f / 0xc000000e (Boot Configuration Data)',
    os: 'windows',
    title: 'Fichier BCD de démarrage manquant ou illisible',
    meaning: 'Le chargeur de démarrage Windows ne trouve plus l’entrée vers C:\\Windows.',
    firstAction: 'Démarrer sur clé WinRE -> Invite de commandes -> diskpart (repérer lettre) -> bcdboot.',
    guideId: 'local-win-winre-demarrage',
    keywords: ['0xc000000f', '0xc000000e', 'bcd', 'winload', 'recovery', 'demarrage']
  },
  {
    id: 'err-win-srttrail',
    code: 'SrtTrail.txt (Échec de la réparation automatique)',
    os: 'windows',
    title: 'Boucle « Préparation de la réparation automatique »',
    meaning: 'Windows n’arrive pas à s’auto-réparer : BCD cassé, mise à jour bloquée ou SSD défaillant.',
    firstAction: 'Dans WinRE, lire C:\\Windows\\System32\\Logfiles\\Srt\\SrtTrail.txt et vérifier SMART avant toute écriture.',
    guideId: 'local-win-winre-demarrage',
    keywords: ['srttrail', 'reparation automatique', 'boucle', 'winre']
  },
  {
    id: 'err-win-bitlocker',
    code: 'Écran bleu BitLocker (Clé de récupération 48 chiffres)',
    os: 'windows',
    title: 'Volume chiffré demandant la clé BitLocker',
    meaning: 'Mise à jour BIOS/TPM, changement carte mère ou sortie de veille Secure Boot modifiée.',
    firstAction: 'Ne PAS formater si le participant veut ses données : retrouver la clé sur son compte Microsoft (aka.ms/myrecoverykey).',
    guideId: 'local-win-bitlocker',
    keywords: ['bitlocker', '48 chiffres', 'tpm', 'cle de recuperation', 'chiffre']
  },
  {
    id: 'err-win-update-0x80070070',
    code: '0x80070070 (Espace disque insuffisant)',
    os: 'windows',
    title: 'Mise à jour bloquée faute de place sur C:',
    meaning: 'Moins de 15 Go libres sur C: pour décompresser Windows Update.',
    firstAction: 'Vider Corbeille, Téléchargements, Windows.old via Nettoyage de disque.',
    guideId: 'local-win-update-bloque',
    keywords: ['0x80070070', 'espace', 'disque plein', 'windows update']
  },

  // SMART & Stockage
  {
    id: 'err-smart-05',
    code: 'SMART ID 05 (Reallocated Sectors Count)',
    os: 'hardware',
    title: 'Secteurs réalloués détectés',
    meaning: 'Le disque a déjà dû remplacer des zones mortes par sa réserve. Dégradation matérielle en cours.',
    firstAction: 'Sauvegarde immédiate et remplacement conseillé par un SSD neuf.',
    guideId: 'local-diag-smart-disque',
    keywords: ['smart', '05', 'reallocated', 'secteurs', 'disque']
  },
  {
    id: 'err-smart-c5',
    code: 'SMART ID C5 (Current Pending Sector Count)',
    os: 'hardware',
    title: 'Secteurs instables en attente de lecture',
    meaning: 'Zones actuellement illisibles sur le disque dur. Risque de gel et perte imminente de fichiers.',
    firstAction: 'Clonage ddrescue / copie des fichiers prioritaires avant tout chkdsk.',
    guideId: 'local-clonage-ddrescue',
    keywords: ['smart', 'c5', 'pending', 'secteurs', 'lent', 'raw']
  },
  {
    id: 'err-smart-nvme-ro',
    code: 'NVMe Media Placed in Read-Only Mode',
    os: 'hardware',
    title: 'SSD NVMe verrouillé en lecture seule',
    meaning: 'Usure maximale atteinte : le contrôleur protège les données existantes en bloquant toute écriture.',
    firstAction: 'Excellente nouvelle pour les données : copier le contenu tout de suite sur un SSD neuf.',
    guideId: 'local-diag-smart-disque',
    keywords: ['nvme', 'read-only', 'lecture seule', 'usure', 'ssd']
  },
  {
    id: 'err-raw-partition',
    code: 'Partition détectée en RAW (0 octet libre)',
    os: 'windows',
    title: 'Table de partition ou superbloc endommagé',
    meaning: 'Retrait USB brutal ou secteur d’amorçage NTFS endommagé.',
    firstAction: 'Ne surtout PAS formater ni accepter le chkdsk automatique ! Utiliser TestDisk/ddrescue.',
    guideId: 'local-clonage-ddrescue',
    keywords: ['raw', 'formater', 'disque', 'partition', 'testdisk']
  },

  // Linux / GRUB
  {
    id: 'err-grub-rescue',
    code: 'grub rescue> (error: unknown filesystem / no such partition)',
    os: 'linux',
    title: 'GRUB ne trouve plus la partition Linux',
    meaning: 'Partition Linux supprimée/redimensionnée ou entrée EFI déplacée par une mise à jour Windows.',
    firstAction: 'Vérifier avec ls (hd0,gpt2) ou démarrer sur Live USB pour réinstaller GRUB.',
    guideId: 'local-linux-grub-demarrage',
    keywords: ['grub rescue', 'unknown filesystem', 'no such partition', 'linux']
  },
  {
    id: 'err-initramfs',
    code: '(initramfs) UNEXPECTED INCONSISTENCY; RUN fsck MANUALLY',
    os: 'linux',
    title: 'Système de fichiers ext4 nécessitant fsck',
    meaning: 'Extinction électrique brutale ou secteur défectueux sur la partition racine.',
    firstAction: 'Vérifier SMART puis exécuter fsck -y /dev/sdaX (ou nvme0n1pX indiqué à l’écran).',
    guideId: 'local-linux-grub-demarrage',
    keywords: ['initramfs', 'fsck', 'inconsistency', 'ubuntu', 'mint']
  },
  {
    id: 'err-linux-mok',
    code: 'Secure Boot / MOK / Pilote Wi-Fi ou NVIDIA bloqué',
    os: 'linux',
    title: 'Module noyau non signé rejeté par Secure Boot',
    meaning: 'Le module dkms (Broadcom/Realtek/NVIDIA) ne charge pas tant que MOK n’est pas enregistré ou Secure Boot coupé.',
    firstAction: 'Désactiver Secure Boot dans le BIOS ou valider le mot de passe MOK au redémarrage bleu.',
    guideId: 'local-linux-wifi-pilotes',
    keywords: ['mok', 'secure boot', 'dkms', 'wifi', 'nvidia', 'linux']
  },
  {
    id: 'err-linux-dpkg-lock',
    code: 'Could not get lock /var/lib/dpkg/lock-frontend',
    os: 'linux',
    title: 'Un autre gestionnaire de paquets tourne ou a planté',
    meaning: 'Mise à jour automatique en arrière-plan ou terminal fermé trop tôt.',
    firstAction: 'Attendre 1 min ou vérifier ps aux | grep apt puis sudo dpkg --configure -a.',
    guideId: 'local-linux-fichiers-fsck',
    keywords: ['dpkg', 'lock', 'apt', 'var/lib/dpkg']
  },

  // macOS
  {
    id: 'err-mac-folder-question',
    code: 'Dossier avec point d’interrogation (?) au démarrage',
    os: 'mac',
    title: 'Aucun disque de démarrage macOS trouvé',
    meaning: 'SSD défaillant, nappe SATA cassée (MacBook Pro 2012) ou système macOS effacé.',
    firstAction: 'Démarrer en Recovery (Cmd+R ou Power long) -> Utilitaire de disque pour voir si le SSD apparaît.',
    guideId: 'local-mac-recovery-demarrage',
    keywords: ['dossier', 'point interrogation', 'mac', 'ssd']
  },
  {
    id: 'err-mac-prohibited',
    code: 'Cercle barré (Sens interdit)',
    os: 'mac',
    title: 'Version macOS incompatible avec ce Mac ou endommagée',
    meaning: 'Le disque contient un macOS trop vieux/récent pour ce modèle ou les fichiers de boot sont cassés.',
    firstAction: 'Cmd + Option + R pour récupérer le dernier macOS compatible et faire S.O.S. APFS.',
    guideId: 'local-mac-recovery-demarrage',
    keywords: ['cercle barre', 'sens interdit', 'prohibited', 'mac']
  },
  {
    id: 'err-mac-globe',
    code: 'Globe terrestre + erreur -2002F / -1008F / -5101F',
    os: 'mac',
    title: 'Internet Recovery Apple bloqué sur le réseau',
    meaning: 'Réseau Wi-Fi captif, WPA3 non supporté par vieux Mac, ou verouillage d’activation iCloud.',
    firstAction: 'Brancher en câble Ethernet ou partager un hotspot téléphone simple ; sinon créer une clé USB macOS.',
    guideId: 'local-mac-recovery-demarrage',
    keywords: ['globe', '-2002f', '-1008f', 'internet recovery', 'mac']
  },

  // Matériel / LED / Bips
  {
    id: 'err-hw-caps-blink',
    code: 'Touche Maj (Caps Lock) ou LED batterie qui clignote en boucle',
    os: 'hardware',
    title: 'Code erreur matériel pré-POST (RAM / CPU / GPU)',
    meaning: 'Sur HP/Dell/Lenovo, le nombre de clignotements blancs/ambre indique le composant en faute (souvent 3 longs + 2 courts = RAM).',
    firstAction: 'Compter le motif exact (longs/courts), débrancher la batterie et réinsérer les barrettes RAM.',
    guideId: 'local-portable-retroeclairage',
    keywords: ['clignote', 'caps lock', 'led', 'bips', 'ram', 'post']
  },
  {
    id: 'err-hw-no-boot-device',
    code: 'No Bootable Device / Boot Device Not Found (3F0)',
    os: 'hardware',
    title: 'Disque absent ou mode UEFI/Legacy inversé',
    meaning: 'HP erreur 3F0 / Acer No Bootable Device : SSD mort, déboîté ou BIOS réinitialisé en Legacy/UEFI contraire à l’installation.',
    firstAction: 'Vérifier si le SSD est listé dans BIOS System Information, sinon ouvrir le capot et inspecter le connecteur.',
    guideId: 'local-portable-ssd',
    keywords: ['3f0', 'no bootable device', 'boot device not found', 'hp', 'acer']
  },
  {
    id: 'err-hw-cmos-checksum',
    code: 'CMOS Checksum Bad / Date and Time Not Set (0250/0271)',
    os: 'hardware',
    title: 'Pile bouton CMOS (CR2032) vide',
    meaning: 'Le BIOS perd l’heure et ses réglages à chaque débranchement secteur (et bloque parfois les certificats HTTPS).',
    firstAction: 'Mesurer la pile CR2032 (doit être > 2,8 V), la remplacer puis remettre l’heure et le mode SATA.',
    guideId: 'local-tour-cmos-bios',
    keywords: ['cmos', 'checksum', 'cr2032', 'pile', 'heure', '0250', '0271']
  },
  {
    id: 'err-hw-usb-overcurrent',
    code: 'USB Device Over Current Status Detected (extinction dans 15s)',
    os: 'hardware',
    title: 'Court-circuit sur un port USB',
    meaning: 'Languette plastique cassée dans un port USB mettant le +5V à la masse, ou périphérique USB en court-circuit.',
    firstAction: 'Inspecter TOUS les ports USB à la lampe, redresser prudemment toute broche tordue PC débranché.',
    guideId: 'local-tour-bloc-alimentation',
    keywords: ['over current', 'usb', '15 secondes', 'court-circuit']
  },
  {
    id: 'err-hw-thermal-shutdown',
    code: 'Thermal Shutdown / Fan Error (90B)',
    os: 'hardware',
    title: 'Ventilateur bloqué ou surchauffe critique au démarrage',
    meaning: 'Erreur HP 90B ou ThinkPad Fan Error : ventilateur grippé, nappe PWM débranchée ou radiateur colmaté.',
    firstAction: 'Souffler la poussière (bloquer les pales !), vérifier la rotation libre et la connexion 4 broches du ventilateur.',
    guideId: 'local-portable-surchauffe',
    keywords: ['90b', 'fan error', 'thermal', 'ventilateur', 'surchauffe']
  }
];
