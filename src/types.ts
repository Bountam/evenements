export type EventType =
  | 'reparothon'
  | 'formation_reparothon'
  | 'fresque_numerique'
  | 'prolonger_vie_ordi'
  | 'kiosque_concours'
  | 'install_fest_linux'
  | 'conference_pollution'
  | 'communaute_pratique';

export type EventStatus = 'a_venir' | 'en_cours' | 'termine' | 'archive';

export interface EventSettings {
  id: string;
  name: string;
  type: EventType;
  date: string;
  location: string;
  partner?: string;
  place?: string;
  status?: EventStatus;
  extraData?: Record<string, any>; // Pour la flexibilité sans mise à jour de schéma
  tags?: string[];
  createdAt: number;
}

// Types spécifiques au Réparothon
export type TicketStatus =
  | 'en_attente'
  | 'assigne'
  | 'en_cours'
  | 'repare'
  | 'semi_repare'
  | 'non_reparable'
  | 'abandonne';

export type DeviceCategory = 'pc_tour' | 'laptop' | 'cellulaire' | 'tablette' | 'autre';
export type OperatingSystem = 'mac' | 'windows' | 'linux' | 'autre' | 'aucun';

export interface RepairTicket {
  id: string;
  eventId: string;
  visitorName: string;
  visitorEmail?: string;
  objectName: string;
  objectCategory: DeviceCategory;
  operatingSystem: OperatingSystem;
  initialDiagnosis: string;
  status: TicketStatus;
  assignedTechId: string | null;
  assignedTechName: string | null;
  resultRemarks: string;
  weightKg: number; // Pour le bilan carbone / impact écologique
  createdAt: number;
  updatedAt: number;
  extraData?: Record<string, any>;
  tags?: string[];
}

export type TechStatus = 'libre' | 'occupe' | 'en_pause';

export interface Technician {
  id: string;
  eventId: string;
  name: string;
  specialties: string[];
  softwareSpecialties?: string[];
  status: TechStatus;
  currentTicketId: string | null;
  tableNumber?: number | null;
  createdAt: number;
}

export interface PartnerLogo {
  id: string;
  name: string;
  type: string;
  data: string; // Base64 image string
}

// Types spécifiques au Kiosque-concours / Teardown
export interface Participant {
  id: string;
  eventId: string;
  name: string;
  email: string;
  postalCode?: string;
  timeMs: number | null; // null si non terminé / en cours
  registeredAt: number;
  extraData?: Record<string, any>; // Par exemple pour stocker des notes spécifiques, matériel assemblé
  tags?: string[];
}

export interface StopwatchState {
  isRunning: boolean;
  startTime: number | null;
  elapsedBeforeStart: number;
}

// État d'une piste de chronométrage concurrent (jusqu'à 10 pistes)
export interface TrackState {
  trackId: number; // 1 à 10
  participantId: string | null;
  participantName: string | null;
  isRunning: boolean;
  startTime: number | null;
  elapsedBeforeStart: number;
  penaltyMs?: number; // Cumul net des pénalités/bonus appliqués sur la piste en cours
  eventId?: string | null; // Événement propriétaire de l'assignation (les pistes sont partagées entre événements)
  judgeId?: string | null; // Identifiant de l'animateur juge qui contrôle la piste
  judgeName?: string | null; // Nom affiché aux autres animateurs pour le départ commun
  // Juge propriétaire de la piste (réservée par le PC hôte) : lui seul peut y placer un joueur
  ownerJudgeId?: string | null;
  ownerJudgeName?: string | null;
}

export type RaffleStatus = 'idle' | 'spinning' | 'celebrating';

export interface RaffleState {
  status: RaffleStatus;
  winnerId: string | null;
  spinStartTime: number | null;
}

// Types génériques pour les autres activités (Fresque, Conférence, Ateliers, etc.)
export interface GenericAttendee {
  id: string;
  eventId: string;
  name: string;
  email?: string;
  presenceConfirmed: boolean;
  notes?: string;
  feedbackScore?: number; // Note de satisfaction de 1 à 5
  feedbackText?: string;
  registeredAt: number;
  extraData?: Record<string, any>; // Pour des métriques clé-valeur libres
  tags?: string[];
}

// Formulaire de contact commun à toutes les activités
export type VolunteerRole = 'accueil' | 'technique' | 'animation' | 'logistique' | 'communication';
export type TechSkill = 'windows' | 'mac' | 'linux' | 'cellulaires' | 'soudure' | 'electronique' | 'reseau' | 'son_eclairage';
export type TshirtSize = '' | 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | '3XL';
export type ContactMode = 'contest' | 'activity' | 'volunteer';
export type ContactSource = 'kiosque_concours' | 'reparothon' | 'install_fest_linux' | 'activite' | 'sondage_benevole';

export interface VolunteerProfile {
  roles: VolunteerRole[];
  techSkills: TechSkill[]; // vide si 'technique' n'est pas coché
  hasVehicle: boolean;
  tshirtSize: TshirtSize;
  dietaryRestrictions: string;
  birthDay: number | null; // 1 à 31
  birthMonth: number | null; // 1 à 12, jamais d'année
}

export interface ContactInfo {
  firstName: string;
  lastName: string;
  pronouns?: string; // ex. « Il / lui », « Elle / elle », « Iel / ellui » ou texte libre ; vide si non précisé
  phone: string; // 10 chiffres sans séparateur au Canada ; texte libre si outsideCanada
  email: string; // en minuscules
  postalCode: string; // « H2W 1Y4 » au Canada ; texte libre si outsideCanada
  outsideCanada: boolean;
  wantsToVolunteer: boolean;
  volunteer?: VolunteerProfile; // présent seulement si wantsToVolunteer
  consent: { activity: number | null; volunteer: number | null; newsletter: number | null }; // horodatage ms ou null
  source: ContactSource;
  updatedAt: number;
}

export type WorkRole =
  | 'admin'
  | 'accueil'
  | 'reparateur'
  | 'assistant'
  | 'formateur'
  | 'juge'
  | 'kiosque_formulaire'
  | 'ecran_public';

export type RepairStage = 'accueil_table' | 'diagnostic' | 'reparation' | 'rapport';
export type FollowUpType = 'aucune' | 'piece_rechange' | 'boutique_insertech' | 'recyclage';
export type ProgressionLevel = 1 | 2 | 3 | 4;
export type LearnerCoachStatus = 'a_aider' | 'en_bonne_voie' | 'maitrise';

export type RepairBarrier =
  | 'Spare parts not available'
  | 'Spare parts too expensive'
  | 'No way to open the product'
  | 'Repair information not available'
  | 'Lack of equipment';

export interface RestartersHistoricalStats {
  groupId: number;
  groupName: string;
  fetchedAt: number;
  totalEvents: number;
  activeEvents: number;
  fixedDevices: number;
  repairableDevices: number;
  deadDevices: number;
  co2TotalKg: number;
  wasteTotalKg: number;
  participants: number;
  hoursVolunteered: number;
}

export interface RestartersUpcomingEvent {
  id: number;
  title: string;
  start: string;
  end: string;
  location: string;
  timezone?: string;
  lat?: number;
  lng?: number;
}

export type PublicDisplaySlideId = 'status' | 'equivalences' | 'highlights' | 'history';

export interface PublicDisplayConfig {
  autoRotate: boolean;
  pinnedSlide: PublicDisplaySlideId | null;
  showHistoryBanner: boolean;
  showChallengeBar: boolean;
  dailyTargetDevices: number;
}

export interface HelpRequestState {
  active: boolean;
  reason: string;
  requestedAt: number;
  helperName?: string;
}

export type TriagePowerState = 'allume' | 'ne_sallume_pas' | 'intermittent';

export interface TriageDetails {
  domain: 'materiel' | 'logiciel';
  symptomIds: string[];
  symptomDetails: string[];
  powerState?: TriagePowerState;
  hasCharger?: boolean;
  hasBackup?: boolean;
  liquidOrDrop?: boolean;
}

export type GuideCommandRisk = 'lecture' | 'modification' | 'destructif';

export interface GuideCommand {
  id: string;
  os: 'windows' | 'linux' | 'mac' | 'bios';
  label: string;
  command: string;
  explanation: string;
  risk: GuideCommandRisk;
}

export type GuideDiagramId = 'm2-keys' | 'ddr-notches' | 'atx-24pin' | 'zif-edp' | 'multimeter-rails';

export interface GuideStopCriteria {
  repare: string;
  pieceACommander: string;
  boutiqueInsertech: string;
  irreparable: string;
}

export interface DiagnosticTrailEntry {
  treeId: string;
  nodeId: string;
  prompt: string;
  choiceLabel: string;
  timestamp: number;
}

export interface DiagnosticSavedResult {
  treeId: string;
  leafId: string;
  cause: string;
  statusSuggestion?: TicketStatus;
  actions?: string[];
  followUpType?: FollowUpType;
  followUpPart?: string;
}

export interface RepairTicketExtraData {
  contact?: ContactInfo;
  consentContact?: boolean;
  consentAt?: number;
  batchId?: string;
  deviceIndex?: number;
  deviceTotal?: number;
  brand?: string;
  model?: string;
  symptoms?: string[];
  triage?: TriageDetails;
  assignedAt?: number;
  serviceStartedAt?: number;
  completedAt?: number;
  tableNumber?: number | null;
  priority?: boolean;
  repairStage?: RepairStage;
  checkedDiagSteps?: string[];
  diagnosticChecks?: string[];
  diagnosticTrail?: DiagnosticTrailEntry[];
  diagnosticResult?: DiagnosticSavedResult | null;
  consultedGuideIds?: string[];
  actionsPerformed?: string[];
  followUpType?: FollowUpType;
  followUpPart?: string;
  followUpDetail?: string;
  helpRequest?: HelpRequestState | null;
  tableCallAt?: number | null;
  companionInstalledAt?: number | null;
  repairBarrier?: RepairBarrier | null;
  deviceAgeYears?: number | null;
  restartersDeviceId?: number | null;
  restartersSyncedAt?: number | null;
  [key: string]: any;
}

export interface LearnerProgression {
  levelBefore?: ProgressionLevel;
  milestonesDuring?: string[];
  coachStatus?: LearnerCoachStatus;
  levelAfter?: ProgressionLevel;
  readyForReparothon?: boolean;
  evaluatedBeforeAt?: number;
  evaluatedAfterAt?: number;
}

// Système de synchronisation local et réseau P2P
export type SyncMessage =
  | { type: 'EVENT_CHANGED'; eventId: string }
  | { type: 'STATE_SYNC'; payload: any }
  | { type: 'TIMER_START'; trackId: number; startTime: number; elapsedBeforeStart: number; penaltyMs?: number; eventId?: string }
  | { type: 'TIMER_START_BATCH'; trackIds: number[]; startTime: number; eventId?: string }
  // Réservation de pistes par un juge (le PC hôte n'accorde que les pistes libres et sans propriétaire)
  | { type: 'JUDGE_CLAIM'; judgeId: string; judgeName: string; trackIds: number[]; eventId?: string }
  // Libérer une piste réservée (laptop administrateur : tablette perdue, juge parti)
  | { type: 'TRACK_RELEASE'; trackId: number; eventId?: string }
  | { type: 'TIMER_STOP'; trackId: number; elapsed: number; penaltyMs?: number; eventId?: string }
  | { type: 'TIMER_RESET'; trackId: number; eventId?: string }
  | { type: 'RAFFLE_START'; spinStartTime: number; winnerId: string }
  | { type: 'RAFFLE_RESET' }
  | { type: 'DB_UPDATE'; timestamp: number }
  | { type: 'PEER_CELEBRATION'; payload: any }
  | {
      type: 'TRACK_ASSIGN';
      trackId: number;
      participantId: string | null;
      participantName: string | null;
      eventId?: string;
      judgeId?: string | null;
      judgeName?: string | null;
      autoAllocate?: boolean;
    }
  | { type: 'TRACKS_STATE_SYNC'; tracks: Record<number, TrackState>; eventId?: string }
  | {
      type: 'PUBLIC_CALL_TABLE';
      ticketId: string;
      visitorShortName: string;
      objectName: string;
      tableNumber: number | null;
      techName: string;
      timestamp: number;
      eventId?: string;
    }
  | {
      type: 'PUBLIC_FLASH_MESSAGE';
      text: string;
      tone: 'info' | 'celebration' | 'warning';
      eventId: string;
      timestamp: number;
    };

// Sauvegarde automatique locale (Snapshots d'urgence et périodiques)
export interface BackupSnapshot {
  id: string;
  eventId: string;
  timestamp: number;
  data: {
    event: EventSettings;
    tickets: RepairTicket[];
    technicians: Technician[];
    participants: Participant[];
    attendees: GenericAttendee[];
  };
}

export interface IfixitCacheEntry {
  key: string;
  kind: 'search' | 'guide';
  lang: 'fr' | 'en';
  payload: any;
  updatedAt: number;
}

export type RepairSymptomDomain =
  | 'alimentation'
  | 'batterie'
  | 'ecran'
  | 'lenteur_os'
  | 'surchauffe'
  | 'clavier_ports'
  | 'wifi'
  | 'linux';

export interface OfflineGuideImage {
  id?: number;
  thumbnailDataUrl?: string;
  fullResUrl?: string;
  mediumUrl?: string;
}

export interface OfflineGuideStep {
  stepid: number;
  orderby: number;
  title: string;
  images: OfflineGuideImage[];
  lines: { text: string; bullet: string; level: number }[];
  detail?: string;
  commands?: GuideCommand[];
  diagramId?: GuideDiagramId;
}

// Article iFixit complet lié à une fiche locale : s'ouvre dans l'application via la clé du PC hôte
export interface IfixitArticleLink {
  guideId: number;
  lang: 'fr' | 'en';
  title: string;
  url?: string;
}

export interface OfflineRepairGuide {
  id: string;
  source: 'builtin' | 'ifixit' | 'custom';
  ifixitGuideId?: number;
  lang: 'fr' | 'en';
  title: string;
  device: string;
  brands: string[];
  models: string[];
  categories: DeviceCategory[];
  operatingSystems?: OperatingSystem[];
  symptomDomains: RepairSymptomDomain[];
  difficulty: string;
  timeRequired: string;
  introduction: string;
  tools: string[];
  parts: string[];
  steps: OfflineGuideStep[];
  updatedAt: number;
  // Articles iFixit complets liés depuis le PC hôte (lien seulement : le contenu reste chez iFixit)
  ifixitLinks?: IfixitArticleLink[];
  // Termes de recherche iFixit proposés pour trouver l'article complet
  ifixitRecherche?: string;
  // Nom de la personne qui a relu la fiche ; chaîne vide = brouillon à relire
  reluPar?: string;
  version?: number;
  stopCriteria?: GuideStopCriteria;
  suggestedActions?: string[];
  suggestedPart?: string;
  keywords?: string[];
  markdownBody?: string;
}

export interface WorkshopNote {
  id: string;
  brand: string;
  modelKey: string;
  deviceLabel: string;
  text: string;
  author: string;
  guideId?: string;
  createdAt: number;
  updatedAt: number;
}

export type GuideFeedbackReason = 'trop_vague' | 'obsolete' | 'manque_etape' | 'erreur' | 'autre';

export interface GuideFeedback {
  id: string;
  guideId: string;
  guideTitle: string;
  vote: 'utile' | 'a_ameliorer';
  reason?: GuideFeedbackReason;
  comment?: string;
  author?: string;
  resolved?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ZimCategory = 'ifixit' | 'docs_os' | 'qa' | 'autre';

export interface ZimArchiveInfo {
  id: string;
  fileName: string;
  name: string;
  category: ZimCategory;
  lang: 'fr' | 'en' | 'multi';
  sizeBytes: number;
}

export interface ZimStatus {
  engineAvailable: boolean;
  running: boolean;
  dir: string;
  archives: ZimArchiveInfo[];
  error?: string;
}

export interface ZimSearchHit {
  zimId: string;
  path: string;
  title: string;
  snippet: string;
  category: ZimCategory;
  lang: 'fr' | 'en' | 'multi';
  archiveName: string;
}

export interface ZimArticleSection {
  heading: string;
  paragraphs: string[];
  codeBlocks: string[];
  warnings: string[];
}

export interface ZimArticleDetail {
  zimId: string;
  path: string;
  title: string;
  category: ZimCategory;
  lang: 'fr' | 'en' | 'multi';
  archiveName: string;
  attribution: string;
  tools: string[];
  parts: string[];
  introduction: string;
  steps: {
    stepid: number;
    orderby: number;
    title: string;
    lines: { text: string; bullet: string; level: number }[];
    images: { path: string; embeddedDataUrl?: string }[];
  }[];
  sections: ZimArticleSection[];
}

export type PublicMediaSlotId = 'video-1' | 'video-2';

export interface PublicMediaItem {
  id: PublicMediaSlotId;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  blob: Blob;
  updatedAt: number;
}

export interface PublicMediaMeta {
  id: PublicMediaSlotId;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  updatedAt: number;
  originalSize?: number;
  durationSec?: number | null;
  optimized?: boolean;
  storageBackend?: 'companion' | 'indexeddb';
  streamUrl?: string;
}

export type PublicCapsuleId =
  | 'capsule_economie_sociale'
  | 'capsule_economie_circulaire'
  | 'capsule_insertion'
  | 'capsule_techno_engage';

export interface PublicCapsuleMetric {
  value: string;
  label: string;
}

export interface PublicCapsuleContent {
  id: PublicCapsuleId;
  adminLabel: string;
  badge: string;
  highlight: string;
  title: string;
  body: string;
  metrics: [PublicCapsuleMetric, PublicCapsuleMetric, PublicCapsuleMetric];
  footer: string;
  tone: 'primary' | 'accent';
  enabled: boolean;
}

export type PublicCapsuleOverride = Partial<
  Pick<PublicCapsuleContent, 'badge' | 'highlight' | 'title' | 'body' | 'metrics' | 'footer' | 'enabled'>
>;

export type PublicShowcaseSlideId = 'prizes' | PublicMediaSlotId | PublicCapsuleId;

export interface PublicMediaShowcaseConfig {
  enabled: boolean;
  slideDurationSec: 8 | 12 | 16;
  slideOrder?: PublicShowcaseSlideId[];
  showPrizes?: boolean;
  videoMuted?: boolean;
  capsules?: Partial<Record<PublicCapsuleId, PublicCapsuleOverride>>;
  /** @deprecated Conservé en lecture seule pour compatibilité rétroactive. */
  showAwareness?: boolean;
}

export interface OdooTicketMeta {
  name: string;
  seatsReserved: number;
  seatsUsed: number;
  seatsAvailable: number;
}

export interface OdooEventMetadata {
  externalId?: string;
  stage: string;
  template: string;
  tagsRaw: string;
  website: string;
  isPublished: boolean;
  lang: string;
  startDateTime: string;
  endDateTime: string;
  venueName: string;
  street?: string;
  street2?: string;
  city?: string;
  zip?: string;
  responsible: string;
  organizer: string;
  ticketsMeta?: OdooTicketMeta[];
  /** Identifiants externes de billets Odoo mémorisés depuis event.registration */
  defaultParticipantTicketExternalId?: string;
  defaultVolunteerTicketExternalId?: string;
  importedAt?: number;
}

export interface OdooRegistrationExternalIds {
  odooRegistrationId?: string;
  odooEventExternalId?: string;
  odooTicketExternalId?: string;
}

export interface SingleEventBackupPayload {
  exportVersion?: string;
  exportedAt?: number;
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  participants: Participant[];
  attendees: GenericAttendee[];
}

export interface MultiEventBackupPayload {
  exportVersion: '2.0';
  kind: 'multi_event';
  exportedAt: number;
  events: SingleEventBackupPayload[];
}
