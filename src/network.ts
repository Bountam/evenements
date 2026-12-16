import { db, notifySync } from './db';
import { resolveEventStatus } from './utils/eventStatus';
import {
  GuideFeedback,
  OfflineRepairGuide,
  RepairTicket,
  SyncMessage,
  TrackState,
  WorkshopNote,
  ZimArticleDetail,
  ZimCategory,
  ZimSearchHit,
  ZimStatus
} from './types';
import { getAppVersion, normalizeVersion } from './utils/updateCheck';
import {
  compressImageToThumbnailDataUrl,
  getAllOfflineGuides,
  matchOfflineGuidesForTicket,
  searchOfflineGuidesLibrary
} from './utils/offlineGuideLibrary';
import type { Lien } from './net/lien';
import { HoteLocal, type EtatHoteLocal } from './net/hoteLocal';
import { arreterServeurTablette, demarrerServeurTablette, majFicheTablette } from './net/tabletteLocale';
import { nouvelleCle } from './net/chiffrement';
import { dateLocale, evenementsAEffacer } from './net/purge';
import {
  DiffusionMaj, estMessageMaj, getEtatReceptionMaj, onReceptionMajChange, recevoirMajTablette,
  reinitialiserEtatReceptionMaj, reinitialiserReceptionMaj, versionCodeDe,
  type ApkPret, type EtatReceptionMaj, type MessageMaj
} from './net/miseAJour';
import { isPcApkCompanionAvailable, loadCachedApkForLanPush, syncGithubApkOnPc } from './utils/apkCache';
import { getNatifMaj } from './native/android';
import { getDeviceRole, matchesPin, PinAttemptTracker, readEventPinLock, readLocked, resetMobileSessionStorage } from './utils/modeLock';
import { sauvegarderMaintenant } from './utils/sqliteBackup';
import {
  applyRemotePublicShowcaseState,
  getLatestPublicShowcaseState,
  registerPublicShowcaseLanTransport,
  requestPublicShowcaseState,
  type PublicShowcaseState
} from './utils/publicShowcaseSync';
import {
  getIfixitGuideDetail,
  searchIfixitGuides,
  setIfixitRelay,
  type IfixitGuideDetail,
  type IfixitGuideSummary,
  type IfixitLang,
  type IfixitRelay,
  type IfixitSearchResponse
} from './services/ifixitService';
import {
  buildZimMediaUrl,
  getZimArticle,
  getZimStatus,
  searchZimLibrary,
  setZimRelay,
  type ZimRelay
} from './services/zimService';

// Types de messages réseau local
export type NetworkMessage =
  | { type: 'DB_WRITE'; table: string; action: 'put' | 'delete'; data: any; opId?: string }
  | { type: 'DB_DELTA'; table: string; action: 'put' | 'delete'; data: any; eventId?: string }
  | { type: 'DB_BATCH_WRITE'; table: string; items: any[]; opId?: string }
  | { type: 'DB_SYNC'; table: string; data: any[] }
  | { type: 'CHRONO_ACTION'; message: SyncMessage; opId?: string }
  | { type: 'ACK'; opId: string }
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'REQUEST_INITIAL_SYNC'; version?: string; eventId?: string }
  // Tablette : événement auquel elle est inscrite (elle ne reçoit que ses données)
  | { type: 'SELECT_EVENT'; eventId: string }
  | { type: 'CLOCK_PING'; t0: number }
  | { type: 'CLOCK_PONG'; t0: number; hostTime: number }
  | {
      type: 'INITIAL_SYNC';
      payload: {
        event: any;
        activeEvents?: any[];
        tickets: any[];
        technicians: any[];
        participants: any[];
        attendees: any[];
        workshopNotes?: WorkshopNote[];
        guideFeedback?: GuideFeedback[];
      };
    }
  | { type: 'GUIDES_SYNC'; ticketId?: string; guides: OfflineRepairGuide[] }
  | { type: 'REQUEST_GUIDE_SEARCH'; requestId: string; query: string; ticketId?: string }
  | { type: 'GUIDE_SEARCH_RESULTS'; requestId: string; guides: OfflineRepairGuide[] }
  // Code de déverrouillage vérifié par le PC hôte (le code circule dans la liaison chiffrée)
  | { type: 'PIN_CHECK'; requestId: string; code: string; eventId?: string }
  // PC hôte → tablette : action de chrono refusée (piste réservée par un autre juge ou déjà occupée)
  | { type: 'CHRONO_REJECTED'; actionType: string; trackId?: number; reason: 'occupee' | 'autre_juge' | 'reservation' }
  | { type: 'PIN_RESULT'; requestId: string; status: 'ok' | 'bad' | 'blocked'; remainingMs?: number; attemptsLeft?: number }
  // Articles iFixit : la tablette demande, le PC hôte interroge iFixit avec SA clé (jamais transmise) et renvoie
  // le texte sans aucune adresse d'image ; les photos suivent une à une, compressées, dans IFIXIT_IMAGE
  | { type: 'IFIXIT_REQUEST'; requestId: string; kind: 'search' | 'guide'; query?: string; enQuery?: string; guideId?: number; lang?: IfixitLang }
  | { type: 'IFIXIT_RESULT'; requestId: string; ok: boolean; search?: IfixitSearchResponse; guide?: IfixitGuideDetail; erreur?: string }
  // stepIndex -1 : miniature du résultat de recherche n° imageIndex
  | { type: 'IFIXIT_IMAGE'; requestId: string; stepIndex: number; imageIndex: number; dataUrl: string }
  // Archives hors-ligne Kiwix (.zim) hébergées par le PC hôte et relayées aux tablettes
  | {
      type: 'ZIM_REQUEST';
      requestId: string;
      kind: 'status' | 'search' | 'article';
      query?: string;
      category?: ZimCategory | 'all';
      zimId?: string;
      path?: string;
    }
  | {
      type: 'ZIM_RESULT';
      requestId: string;
      ok: boolean;
      status?: ZimStatus;
      hits?: ZimSearchHit[];
      article?: ZimArticleDetail;
      erreur?: string;
    }
  | { type: 'ZIM_IMAGE'; requestId: string; stepIndex: number; imageIndex: number; dataUrl: string }
  | { type: 'PUBLIC_SHOWCASE_STATE'; state: PublicShowcaseState }
  | { type: 'PUBLIC_SHOWCASE_REQUEST'; eventId: string }
  | MessageMaj;

export type IfixitResultMessage = Extract<NetworkMessage, { type: 'IFIXIT_RESULT' }>;
export type IfixitImageMessage = Extract<NetworkMessage, { type: 'IFIXIT_IMAGE' }>;
export type ZimResultMessage = Extract<NetworkMessage, { type: 'ZIM_RESULT' }>;
export type ZimImageMessage = Extract<NetworkMessage, { type: 'ZIM_IMAGE' }>;

// Tablette : délai d'attente d'une réponse iFixit relayée (le PC peut essayer FR puis EN, 6 s chacun)
export const IFIXIT_RELAY_TIMEOUT_MS = 20_000;
export const IFIXIT_HOST_UNREACHABLE =
  'PC hôte injoignable : les articles iFixit passent par le PC. Les guides locaux restent disponibles.';
const IFIXIT_IMAGE_WIDTH = 640;
const IFIXIT_THUMB_WIDTH = 160;
const IFIXIT_MAX_IMAGES = 90;
const IFIXIT_LISTENER_MS = 3 * 60_000;

// Tables dont chaque ligne appartient à un événement (champ eventId)
const EVENT_TABLES = new Set(['tickets', 'technicians', 'participants', 'attendees']);
// Tablette : événement choisi à l'onboarding, et anciens événements à effacer après leur journée
export const TABLET_EVENT_KEY = 'insertech_tablette_evenement';
export const PURGE_KEY = 'insertech_events_a_purger';
const PURGE_INTERVAL_MS = 30 * 60_000;


export type HostPinResult = Extract<NetworkMessage, { type: 'PIN_RESULT' }>;

// Délai d'attente de la réponse du PC avant de vérifier avec la copie locale
export const PIN_CHECK_TIMEOUT_MS = 2000;

export type SyncIndicatorColor = 'blue' | 'yellow' | 'red';

const OUTBOX_KEY = 'insertech_net_outbox';
const HEARTBEAT_MS = 4000;
const HOST_SILENCE_MS = 30000;
const CLIENT_SILENCE_MS = 45000;
const SESSION_KEY_KEY = 'insertech_net_session_key';
const TABLET_NAME_KEY = 'insertech_net_tablet_name';
const EVENT_NAME_KEY = 'insertech_net_event_nom';

class P2PNetworkManager {
  connections: Lien[] = [];
  role: 'host' | 'client' | 'standalone' = 'standalone';
  // Activité partagée par l'hôte : suit l'activité ouverte sur le PC principal (voir setHostEvent)
  private hostEventId: string | null = null;
  sessionId: string = '';
  isConnecting: boolean = false;
  onStatusChange: ((status: string) => void) | null = null;
  onTracksSync: ((tracks: Record<number, TrackState>) => void) | null = null;
  private tracksSyncListeners = new Set<(tracks: Record<number, TrackState>) => void>();
  private judgeIdsByConn = new Map<string, Set<string>>();
  onCelebration: ((payload: any) => void) | null = null;
  onRaffleAction: ((action: SyncMessage) => void) | null = null;
  // Tablette : le PC a refusé une action de chrono (message à afficher au juge)
  onChronoRejected: ((info: { actionType: string; trackId?: number; reason: string }) => void) | null = null;
  onClientVersionsChange: ((mismatchedVersions: string[]) => void) | null = null;
  onActivityStateChange: (() => void) | null = null;
  onActiveEventsSync: ((events: any[]) => void) | null = null;
  onNewMobileSession: ((code: string) => void) | null = null;
  // Tablette : messages à afficher pendant une mise à jour envoyée par le PC
  onMajTablette: ((texte: string) => void) | null = null;
  private diffusionMaj: DiffusionMaj | null = null;
  private abonnesMaj = new Set<(d: DiffusionMaj | null) => void>();
  private surEcranArrivee = true;
  private autoApkPret: ApkPret | null = null;
  private autoApkPrepPromise: Promise<ApkPret | null> | null = null;
  private autoApkGitHubSyncFait = false;
  private autoProposeConn = new Set<string>();
  private availableHostEvents: any[] = [];

  // Versions des tablettes connectées au PC principal (connectionId -> version X.Y.Z)
  private clientVersions = new Map<string, string>();
  private sentGuideIdsByConn = new Map<string, Set<string>>();
  private pendingGuideSearches = new Map<string, (guides: OfflineRepairGuide[]) => void>();
  private pendingPinChecks = new Map<string, (result: HostPinResult | null) => void>();
  private pinAttempts = new PinAttemptTracker();
  // Tablette : demandes iFixit relayées par le PC et réception des photos qui suivent
  private pendingIfixit = new Map<string, (result: IfixitResultMessage | null) => void>();
  private ifixitImageListeners = new Map<string, (img: IfixitImageMessage) => void>();
  // PC hôte : dernière demande iFixit de chaque tablette (les photos d'un article abandonné ne sont plus envoyées)
  private latestIfixitByConn = new Map<string, string>();
  // Tablette & hôte : relais Kiwix (.zim)
  private pendingZim = new Map<string, (result: ZimResultMessage | null) => void>();
  private zimImageListeners = new Map<string, (img: ZimImageMessage) => void>();
  private latestZimByConn = new Map<string, string>();
  // PC hôte : événement choisi par chaque tablette (absent = elle suit l'événement ouvert sur le PC)
  private eventByConn = new Map<string, string>();
  private purgeTimer: ReturnType<typeof setInterval> | null = null;

  // PC hôte : appel des tablettes du réseau local (voir src/net/hoteLocal.ts)
  private hoteLocal: HoteLocal | null = null;
  private etatHoteLocal: EtatHoteLocal | null = null;
  private abonnesHoteLocal = new Set<(etat: EtatHoteLocal | null) => void>();
  private arretHoteLocal: (() => void) | null = null;

  // Variables locales temporaires pour l'état des chronos isolées par événement (jusqu'à 10 pistes chacun)
  private createEmptyTracks(): Record<number, TrackState> {
    const map: Record<number, TrackState> = {};
    for (let i = 1; i <= 10; i++) {
      map[i] = { trackId: i, participantId: null, participantName: null, isRunning: false, startTime: null, elapsedBeforeStart: 0 };
    }
    return map;
  }

  private tracksByEvent: Record<string, Record<number, TrackState>> = {
    __default__: this.createEmptyTracks()
  };
  private activeTracksEventId = '__default__';
  tracksState: Record<number, TrackState> = this.tracksByEvent.__default__;

  // Décalage d'horloge avec le PC Principal (ms) : heure commune = Date.now() + clockOffset.
  // Les chronos et le tirage sont horodatés dans cette heure commune pour que tous les appareils
  // affichent et enregistrent le même temps, même si leurs horloges ne sont pas à l'heure.
  clockOffset: number = 0;
  private clockSyncInterval: any = null;
  private clockSamples: { rtt: number; offset: number }[] = [];

  // Envois d'une tablette pas encore confirmés par le PC principal (écritures et chronos).
  // Conservés dans localStorage : ils survivent à une coupure Wi-Fi, à la mise en veille ou à un
  // rechargement, et sont renvoyés à la reconnexion jusqu'à confirmation (ACK).
  private outbox: (NetworkMessage & { opId: string })[] = [];

  // Tablette : session mémorisée ; elle attend que le PC hôte l'appelle (elle n'appelle personne)
  private joinCode: string | null = null;
  private joinEventId = 'temp';
  // Depuis quand la tablette est sans lien avec le PC (null : liée, ou hors session)
  private hostLostSince: number | null = null;

  // Battement de cœur : une liaison peut mourir sans événement « close » (veille, Wi-Fi)
  private heartbeatInterval: any = null;
  private stopVisibilityListener: (() => void) | null = null;
  private lastHostMessageAt = 0;
  private hostAnswersPing = false;
  private lastClientPingAt = new Map<string, number>();

  // Messages traités un à un par liaison : une écriture reçue avant une demande de synchro
  // complète est enregistrée avant que la synchro soit lue dans la base
  private incomingChains = new Map<string, Promise<void>>();

  // Canal de synchronisation inter-onglets / multi-fenêtres (HDMI Écran Public local)
  chronoChannel: BroadcastChannel | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const cleanTrackMap = (rawMap: any): Record<number, TrackState> => {
        const cleaned = this.createEmptyTracks();
        if (!rawMap || typeof rawMap !== 'object') return cleaned;
        for (const [k, raw] of Object.entries(rawMap)) {
          const id = Number(k);
          const t = raw as TrackState | undefined;
          if (!cleaned[id] || !t || typeof t !== 'object') continue;
          cleaned[id] =
            !t.participantId && !t.isRunning
              ? { ...cleaned[id], ...t, ownerJudgeId: null, ownerJudgeName: null }
              : { ...cleaned[id], ...t };
        }
        return cleaned;
      };

      try {
        const savedByEvent = localStorage.getItem('insertech_tracks_by_event');
        if (savedByEvent) {
          const parsed = JSON.parse(savedByEvent);
          if (parsed && typeof parsed === 'object') {
            for (const [evKey, rawTracks] of Object.entries(parsed)) {
              if (evKey) this.tracksByEvent[evKey] = cleanTrackMap(rawTracks);
            }
          }
        } else {
          const savedTracks = localStorage.getItem('insertech_tracks_state');
          if (savedTracks) {
            const parsed = JSON.parse(savedTracks);
            const cleaned = cleanTrackMap(parsed);
            for (const t of Object.values(cleaned)) {
              if (t.participantId || t.isRunning) {
                const evKey = t.eventId || '__default__';
                if (!this.tracksByEvent[evKey]) this.tracksByEvent[evKey] = this.createEmptyTracks();
                this.tracksByEvent[evKey][t.trackId] = { ...t };
              }
            }
          }
        }
        const storedActiveEvent = localStorage.getItem('insertech_active_event_id') || localStorage.getItem('insertech_net_event_id');
        if (storedActiveEvent && this.tracksByEvent[storedActiveEvent]) {
          this.activeTracksEventId = storedActiveEvent;
        }
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
      } catch (e) {
        // Ignorer si corrompu
      }

      try {
        const savedOutbox = localStorage.getItem(OUTBOX_KEY);
        if (savedOutbox) this.outbox = JSON.parse(savedOutbox);
      } catch (e) {
        this.outbox = [];
      }

      // Les autres fenêtres du même ordinateur (écran public) reprennent le décalage de la console
      if (localStorage.getItem('insertech_net_role') === 'client') {
        const savedOffset = Number(localStorage.getItem('insertech_clock_offset'));
        if (Number.isFinite(savedOffset)) this.clockOffset = savedOffset;
      }

      if ('BroadcastChannel' in window) {
        this.chronoChannel = new BroadcastChannel('insertech_chrono_sync_channel');
        this.chronoChannel.onmessage = (event) => {
          if (event.data && event.data.type === 'LOCAL_CHRONO_ACTION') {
            this.applyChronoAction(event.data.action, false);
          } else if (event.data && event.data.type === 'LOCAL_CLOCK_OFFSET' && typeof event.data.offset === 'number') {
            this.clockOffset = event.data.offset;
          }
        };
      }

      registerPublicShowcaseLanTransport({
        broadcastState: (state) => {
          if (this.role === 'host') {
            this.broadcast({ type: 'PUBLIC_SHOWCASE_STATE', state });
          } else if (this.role === 'client') {
            this.sendToHost({ type: 'PUBLIC_SHOWCASE_STATE', state });
          }
        },
        requestState: (reqEventId) => {
          if (this.role === 'client') {
            this.sendToHost({ type: 'PUBLIC_SHOWCASE_REQUEST', eventId: reqEventId });
          }
        }
      });
    }
  }

  // Heure commune (horloge du PC Principal) à utiliser pour tout calcul de chrono ou de tirage
  now(): number {
    return Date.now() + this.clockOffset;
  }

  private setClockOffset(offset: number) {
    this.clockOffset = offset;
    try {
      localStorage.setItem('insertech_clock_offset', String(offset));
    } catch (e) {
      // Ignorer quota localStorage
    }
    if (this.chronoChannel) {
      try {
        this.chronoChannel.postMessage({ type: 'LOCAL_CLOCK_OFFSET', offset });
      } catch (e) {
        // Ignorer
      }
    }
  }

  // Mesurer le décalage avec le PC Principal : rafale de 5 allers-retours, l'échantillon le plus
  // rapide (plus petit aller-retour) est le plus précis. Répété chaque minute pour suivre la dérive.
  private startClockSync() {
    this.stopClockSync();
    const burst = () => {
      this.clockSamples = [];
      for (let i = 0; i < 5; i++) {
        setTimeout(() => {
          const conn = this.connections[0];
          if (conn && conn.open) conn.send({ type: 'CLOCK_PING', t0: Date.now() });
        }, i * 250);
      }
    };
    burst();
    this.clockSyncInterval = setInterval(burst, 60000);
  }

  private stopClockSync() {
    if (this.clockSyncInterval) {
      clearInterval(this.clockSyncInterval);
      this.clockSyncInterval = null;
    }
  }

  private handleClockPong(t0: number, hostTime: number) {
    const t1 = Date.now();
    const rtt = t1 - t0;
    if (rtt < 0 || rtt > 10000) return;
    this.clockSamples.push({ rtt, offset: hostTime + rtt / 2 - t1 });
    const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.setClockOffset(Math.round(best.offset));
  }

  updateStatus(status: string) {
    if (this.onStatusChange) {
      this.onStatusChange(status);
    }
    if (this.onActivityStateChange) {
      this.onActivityStateChange();
    }
  }

  isUpdateBlocked(): boolean {
    const hasRunningTrack = Object.values(this.tracksByEvent).some((evTracks) =>
      Object.values(evTracks).some((t) => Boolean(t && t.isRunning))
    );
    return this.role !== 'standalone' || Boolean(this.sessionId) || this.connections.length > 0 || hasRunningTrack;
  }

  getMismatchedClientVersions(): string[] {
    if (this.role !== 'host') return [];
    const hostVer = getAppVersion();
    const mismatched = new Set<string>();
    for (const ver of this.clientVersions.values()) {
      if (ver && ver !== hostVer) mismatched.add(ver);
    }
    return Array.from(mismatched);
  }

  private notifyClientVersions() {
    if (this.onClientVersionsChange) {
      this.onClientVersionsChange(this.getMismatchedClientVersions());
    }
    if (this.onActivityStateChange) {
      this.onActivityStateChange();
    }
  }

  // DÉMARRER LA SESSION HÔTE (PC Principal)
  // Le PC n'écoute pas : il appelle les tablettes qui attendent cette session (code + clé). Rien ne passe
  // par internet, et Windows ne demande ni pare-feu ni droits administrateur pour des connexions sortantes.
  async startHost(eventId: string, existingCode?: string, _keepTrying = false): Promise<string> {
    this.stopHoteLocal();
    this.role = 'host';
    this.hostEventId = eventId;
    this.isConnecting = false;
    this.stopClockSync();
    this.setClockOffset(0); // Le PC Principal est l'horloge de référence

    if (existingCode) {
      this.sessionId = existingCode;
    } else {
      // Identifiant de session court et lisible (ex: INS-4821-AB12)
      const randomCode = Math.floor(1000 + Math.random() * 9000);
      this.sessionId = `INS-${randomCode}-${eventId.substring(4, 8).toUpperCase()}`;
    }
    // La clé est gardée tant que la session dure : les tablettes déjà réglées restent reconnues
    const savedKey = existingCode ? localStorage.getItem(SESSION_KEY_KEY) : null;
    const key = savedKey || nouvelleCle();

    // Sauvegarder les paramètres réseau pour la reprise automatique (rechargement)
    localStorage.setItem('insertech_net_role', 'host');
    localStorage.setItem('insertech_net_session_code', this.sessionId);
    localStorage.setItem('insertech_net_event_id', eventId);
    localStorage.setItem(SESSION_KEY_KEY, key);
    this.setActiveTracksEvent(eventId);

    this.startHostWatchdog();
    void this.preparerCacheApkAuto();

    const hote = new HoteLocal(this.sessionId, key, (lien) => this.attachClientLien(lien));
    this.hoteLocal = hote;
    this.arretHoteLocal = hote.onChange((etat) => {
      this.etatHoteLocal = etat;
      this.abonnesHoteLocal.forEach((cb) => cb(etat));
    });
    hote.demarrer();
    this.updateStatus('En ligne (Hôte, aucune tablette)');
    return this.sessionId;
  }

  private stopHoteLocal() {
    this.arretHoteLocal?.();
    this.arretHoteLocal = null;
    this.hoteLocal?.arreter();
    this.hoteLocal = null;
    this.etatHoteLocal = null;
    this.abonnesHoteLocal.forEach((cb) => cb(null));
  }

  // Clé de la session ouverte (PC hôte ou tablette), à saisir ou scanner sur les tablettes
  getSessionKey(): string | null {
    return this.role === 'standalone' ? null : localStorage.getItem(SESSION_KEY_KEY);
  }

  // PC hôte : nouvelle clé de session. Toutes les tablettes sont déconnectées et devront scanner le
  // nouveau QR (ou saisir la nouvelle clé) ; le code de session ne change pas.
  async renouvelerCle(): Promise<string> {
    if (this.role !== 'host' || !this.sessionId || !this.hostEventId) throw new Error('Aucune session hôte ouverte');
    const cle = nouvelleCle();
    localStorage.setItem(SESSION_KEY_KEY, cle);
    for (const conn of [...this.connections]) {
      try {
        conn.close();
      } catch {
        // Déjà fermée
      }
    }
    await this.startHost(this.hostEventId, this.sessionId, true);
    return cle;
  }

  // PC hôte : envoie l'APK à toutes les tablettes reliées (et à celles qui se relieront avec une version plus ancienne)
  setSurEcranArrivee(actif: boolean) {
    this.surEcranArrivee = actif;
  }

  getEtatReceptionMaj(): EtatReceptionMaj | null {
    return getEtatReceptionMaj();
  }

  onReceptionMajChange(cb: (etat: EtatReceptionMaj | null) => void): () => void {
    return onReceptionMajChange(cb);
  }

  fermerEtatReceptionMaj() {
    reinitialiserEtatReceptionMaj();
  }

  private creerDiffusionMaj(apk: ApkPret): DiffusionMaj {
    const diffusion = new DiffusionMaj(apk);
    this.diffusionMaj = diffusion;
    diffusion.onChange(() => this.abonnesMaj.forEach((cb) => cb(diffusion)));
    return diffusion;
  }

  async preparerCacheApkAuto(forcerSyncGithub = false): Promise<ApkPret | null> {
    if (this.role !== 'host' || !isPcApkCompanionAvailable()) return null;
    if (this.autoApkPrepPromise && !forcerSyncGithub) return this.autoApkPrepPromise;
    const tache = (async () => {
      try {
        if (!this.autoApkPret) {
          this.autoApkPret = await loadCachedApkForLanPush();
        }
        const enLigne = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (enLigne && (!this.autoApkGitHubSyncFait || forcerSyncGithub)) {
          this.autoApkGitHubSyncFait = true;
          const res = await syncGithubApkOnPc();
          if (res?.ok && res.cached) {
            if (!this.autoApkPret || this.autoApkPret.sha256 !== res.cached.sha256) {
              const frais = await loadCachedApkForLanPush();
              if (frais) this.autoApkPret = frais;
            }
          }
        }
        if (this.autoApkPret && this.role === 'host') {
          for (const conn of this.connections) {
            if (!conn.open) continue;
            const ver = this.clientVersions.get(conn.connectionId);
            if (ver) this.tenterMajAutoTablette(conn, ver);
          }
        }
        return this.autoApkPret;
      } catch {
        return this.autoApkPret;
      } finally {
        if (this.autoApkPrepPromise === tache) this.autoApkPrepPromise = null;
      }
    })();
    this.autoApkPrepPromise = tache;
    return tache;
  }

  private tenterMajAutoTablette(conn: Lien, clientVersion: string) {
    if (this.role !== 'host' || !this.autoApkPret || !conn.open) return;
    if (this.autoProposeConn.has(conn.connectionId)) return;
    const code = versionCodeDe(clientVersion);
    if (code === null || code >= this.autoApkPret.versionCode) return;
    const diffusion =
      this.diffusionMaj && this.diffusionMaj.apk.versionCode >= this.autoApkPret.versionCode
        ? this.diffusionMaj
        : this.creerDiffusionMaj(this.autoApkPret);
    this.autoProposeConn.add(conn.connectionId);
    diffusion.proposer(conn, { automatique: true });
    this.abonnesMaj.forEach((cb) => cb(diffusion));
  }

  lancerMiseAJour(apk: ApkPret, opts?: { automatique?: boolean }): DiffusionMaj {
    if (this.role !== 'host') throw new Error('Aucune session hôte ouverte');
    this.autoApkPret = apk;
    const diffusion = this.creerDiffusionMaj(apk);
    for (const conn of this.connections) {
      if (conn.open) diffusion.proposer(conn, opts);
    }
    this.abonnesMaj.forEach((cb) => cb(diffusion));
    return diffusion;
  }

  renvoyerMiseAJour(nomTablette: string) {
    const conn = this.connections.find((c) => c.open && c.idDistant === nomTablette);
    if (conn && this.diffusionMaj) this.diffusionMaj.proposer(conn);
  }

  getDiffusionMaj(): DiffusionMaj | null {
    return this.diffusionMaj;
  }

  onMajChange(cb: (d: DiffusionMaj | null) => void): () => void {
    this.abonnesMaj.add(cb);
    cb(this.diffusionMaj);
    return () => this.abonnesMaj.delete(cb);
  }

  // Tablette : attendre que le PC ait accusé réception de tous les envois en attente (au plus delaiMs)
  async attendreFileVide(delaiMs = 5000): Promise<boolean> {
    const fin = Date.now() + delaiMs;
    // Les envois en attente sont déjà partis (ou repartiront à la reconnexion) : on attend leurs accusés
    while (this.outbox.length > 0 && Date.now() < fin) {
      await new Promise((r) => setTimeout(r, 200));
    }
    return this.outbox.length === 0;
  }

  getHoteLocal(): HoteLocal | null {
    return this.hoteLocal;
  }

  onHoteLocalChange(cb: (etat: EtatHoteLocal | null) => void): () => void {
    this.abonnesHoteLocal.add(cb);
    cb(this.etatHoteLocal);
    return () => this.abonnesHoteLocal.delete(cb);
  }

  // Une tablette authentifiée vient d'être reliée au PC hôte
  private attachClientLien(conn: Lien) {
    this.connections.push(conn);
    this.updateStatus(`Connecté (${this.connections.length} appareils)`);

    conn.on('data', (data) => {
      this.enqueueIncoming(conn, data as NetworkMessage, () => this.eventForConn(conn));
    });

    conn.on('close', () => {
      this.connections = this.connections.filter(c => c.connectionId !== conn.connectionId);
      this.diffusionMaj?.lienFerme(conn);
      this.lastClientPingAt.delete(conn.connectionId);
      this.incomingChains.delete(conn.connectionId);
      this.eventByConn.delete(conn.connectionId);
      const lostJudges = this.judgeIdsByConn.get(conn.connectionId);
      this.judgeIdsByConn.delete(conn.connectionId);
      if (lostJudges && lostJudges.size > 0 && this.role === 'host') {
        let releasedAny = false;
        for (const [evId, evTracks] of Object.entries(this.tracksByEvent)) {
          for (const [key, track] of Object.entries(evTracks)) {
            const trackId = Number(key);
            if (
              track &&
              track.ownerJudgeId &&
              lostJudges.has(track.ownerJudgeId) &&
              !track.participantId &&
              !track.isRunning
            ) {
              evTracks[trackId] = { ...track, ownerJudgeId: null, ownerJudgeName: null };
              releasedAny = true;
              this.broadcast({ type: 'CHRONO_ACTION', message: { type: 'TRACK_RELEASE', trackId, eventId: evId } });
            }
          }
        }
        if (releasedAny) {
          this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
          this.persistTracksState();
          this.emitTracksSync();
        }
      }
      if (this.clientVersions.delete(conn.connectionId)) {
        this.notifyClientVersions();
      }
      if (this.role === 'host') {
        this.updateStatus(this.connections.length > 0 ? `Connecté (${this.connections.length} appareils)` : 'En ligne (Hôte, aucune tablette)');
      }
    });
  }

  // L'hôte ferme les liaisons des tablettes muettes depuis trop longtemps (veille, hors de portée) :
  // il les rappellera au tour suivant et le nombre d'appareils affiché reste juste
  private startHostWatchdog() {
    this.stopHeartbeat();
    let lastTickAt = Date.now();
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      const gap = now - lastTickAt;
      lastTickAt = now;
      if (gap > HEARTBEAT_MS * 3) {
        // L'onglet PC a été ralenti ou suspendu : accorder une période de grâce plutôt que couper d'un coup
        for (const conn of this.connections) {
          if (this.lastClientPingAt.has(conn.connectionId)) {
            this.lastClientPingAt.set(conn.connectionId, now);
          }
        }
        return;
      }
      for (const conn of this.connections) {
        const last = this.lastClientPingAt.get(conn.connectionId);
        if (last !== undefined && now - last > CLIENT_SILENCE_MS) {
          this.lastClientPingAt.delete(conn.connectionId);
          try {
            conn.close();
          } catch (e) {
            // Déjà fermée
          }
        }
      }
    }, HEARTBEAT_MS);
  }

  private stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    this.stopVisibilityListener?.();
    this.stopVisibilityListener = null;
  }

  // Traiter les messages d'une liaison dans leur ordre d'arrivée, un à la fois
  private enqueueIncoming(conn: Lien, msg: NetworkMessage, eventId: () => string) {
    const key = conn.connectionId;
    const previous = this.incomingChains.get(key) ?? Promise.resolve();
    const next = previous
      .then(() => this.handleIncomingData(conn, msg, eventId()))
      .catch((e) => console.error('Erreur de traitement du message réseau :', e));
    this.incomingChains.set(key, next);
  }

  // REJOINDRE UNE SESSION (tablette)
  // La tablette mémorise le code et la clé, démarre son serveur local et attend l'appel du PC hôte.
  // options.cle et options.nom : sinon ceux déjà mémorisés (reprise après un redémarrage)
  async joinSession(code: string, eventId: string, options: boolean | { cle?: string; nom?: string; evenement?: string } = {}): Promise<void> {
    const opts = typeof options === 'object' ? options : {};
    if (opts.evenement !== undefined) {
      if (opts.evenement) localStorage.setItem(EVENT_NAME_KEY, opts.evenement);
      else localStorage.removeItem(EVENT_NAME_KEY);
    }
    const key = opts.cle || localStorage.getItem(SESSION_KEY_KEY);
    const name = opts.nom || localStorage.getItem(TABLET_NAME_KEY) || 'Tablette';
    if (!key) throw new Error('Clé de session manquante');
    const isNewSession = Boolean(opts.cle);
    if (isNewSession) {
      this.outbox = [];
      this.persistOutbox();
      this.availableHostEvents = [];
      if (this.onActiveEventsSync) this.onActiveEventsSync([]);
      localStorage.removeItem(TABLET_EVENT_KEY);
      localStorage.removeItem('insertech_active_event_id');
      resetMobileSessionStorage();
    } else if (this.joinCode && this.joinCode !== code) {
      // Nouvelle session : les envois en attente visaient l'ancien PC principal
      this.outbox = [];
      this.persistOutbox();
    }
    this.role = 'client';
    this.startPurgeTimer();
    this.joinCode = code;
    this.sessionId = code;
    this.joinEventId = eventId;
    this.hostLostSince = Date.now();

    // Sauvegarder les paramètres réseau pour la reprise automatique (rechargement)
    localStorage.setItem('insertech_net_role', 'client');
    localStorage.setItem('insertech_net_session_code', code);
    localStorage.setItem('insertech_net_event_id', eventId);
    localStorage.setItem(SESSION_KEY_KEY, key);
    localStorage.setItem(TABLET_NAME_KEY, name);
    if (isNewSession && this.onNewMobileSession) {
      this.onNewMobileSession(code);
    }

    this.updateStatus('En attente du PC hôte');
    await demarrerServeurTablette({ code, cle: key, nom: name }, (lien) => this.attachHostLien(lien));
  }

  getTabletName(): string {
    return localStorage.getItem(TABLET_NAME_KEY) || '';
  }

  // Tablette : nouveau nom affiché dans la liste du PC hôte (fiche /decouverte)
  async renommerTablette(nom: string): Promise<void> {
    const propre = nom.trim().slice(0, 40);
    if (!propre) throw new Error('Nom vide');
    localStorage.setItem(TABLET_NAME_KEY, propre);
    if (this.role === 'client') await majFicheTablette(propre, this.joinCode);
  }

  // Tablette : nom de l'événement lu dans le QR du PC (affichage seulement)
  getEventNom(): string {
    return localStorage.getItem(EVENT_NAME_KEY) || '';
  }

  // Tablette : depuis quand aucun lien avec le PC (ms), ou null si liée ou hors session
  getHostLostSince(): number | null {
    return this.role === 'client' ? this.hostLostSince : null;
  }

  getPendingCount(): number {
    return this.outbox.length;
  }

  getAvailableHostEvents(): any[] {
    return this.availableHostEvents;
  }

  getSyncIndicatorColor(): SyncIndicatorColor {
    if (this.role === 'host') {
      return this.sessionId ? 'blue' : 'yellow';
    }
    if (this.role === 'client') {
      if (!this.isLinkedToHost() || this.hostLostSince !== null) {
        return this.hostLostSince !== null && Date.now() - this.hostLostSince > 45_000 ? 'red' : 'yellow';
      }
      return this.outbox.length > 0 ? 'yellow' : 'blue';
    }
    return 'red';
  }

  private isLinkedToHost(): boolean {
    return this.connections.length > 0 && this.connections[0].open;
  }

  // Le PC hôte vient d'appeler la tablette et l'authentification a réussi
  private attachHostLien(conn: Lien) {
    if (this.role !== 'client') {
      conn.close();
      return;
    }
    const previous = this.connections[0];
    if (previous && previous !== conn) {
      this.connections = [];
      try {
        previous.close();
      } catch (e) {
        // Déjà fermée
      }
    }
    this.connections = [conn];
    this.lastHostMessageAt = Date.now();
    this.hostAnswersPing = false;
    this.hostLostSince = null;
    this.updateStatus('Connecté au PC Principal');

    conn.on('data', (data) => {
      if (this.connections[0] === conn) this.lastHostMessageAt = Date.now();
      this.enqueueIncoming(conn, data as NetworkMessage, () => this.joinEventId);
    });
    conn.on('error', () => this.handleLostHost(conn));
    conn.on('close', () => this.handleLostHost(conn));

    // Renvoyer d'abord tout ce que le PC principal n'a pas confirmé (coupure, veille, rechargement),
    // puis demander sa base : il traite les messages dans l'ordre, la synchro les inclura
    for (const pendingMsg of this.outbox) {
      try {
        conn.send(pendingMsg);
      } catch (e) {
        console.error('Erreur de renvoi en attente :', e);
      }
    }
    conn.send({ type: 'REQUEST_INITIAL_SYNC', version: getAppVersion(), eventId: this.readTabletEvent() ?? undefined });

    // Se caler sur l'horloge du Master
    this.startClockSync();
    this.startClientHeartbeat(conn);
  }

  // La liaison au PC principal est perdue : les écritures restent en attente et le PC rappellera
  private handleLostHost(conn: Lien) {
    if (this.connections[0] !== conn) return;
    this.connections = [];
    this.incomingChains.delete(conn.connectionId);
    this.stopClockSync(); // Garder le dernier décalage mesuré pendant la déconnexion
    this.stopHeartbeat();
    try {
      conn.close();
    } catch (e) {
      // Déjà fermée
    }
    if (this.role !== 'client') return;
    this.hostLostSince = Date.now();
    this.updateStatus('En attente du PC hôte');
  }

  private startClientHeartbeat(conn: Lien) {
    this.stopHeartbeat();
    let lastTickAt = Date.now();
    this.heartbeatInterval = setInterval(() => {
      if (this.connections[0] !== conn) return;
      const now = Date.now();
      const gap = now - lastTickAt;
      lastTickAt = now;
      if (gap > HEARTBEAT_MS * 3) {
        // Reprise après veille ou suspension WebView : vérifier par un PING avant de déclarer le PC perdu
        this.lastHostMessageAt = now;
      } else if (this.hostAnswersPing && now - this.lastHostMessageAt > HOST_SILENCE_MS) {
        // Un PC principal d'une version antérieure ne répond pas : ne pas couper sa liaison pour autant
        this.handleLostHost(conn);
        return;
      }
      if (conn.open) {
        try {
          conn.send({ type: 'PING' });
        } catch (e) {
          this.handleLostHost(conn);
        }
      }
    }, HEARTBEAT_MS);

    if (typeof document !== 'undefined') {
      const onVisibility = () => {
        if (document.visibilityState === 'visible' && this.connections[0] === conn && conn.open) {
          const now = Date.now();
          lastTickAt = now;
          this.lastHostMessageAt = now;
          try {
            conn.send({ type: 'PING' });
          } catch (e) {
            this.handleLostHost(conn);
          }
        }
      };
      document.addEventListener('visibilitychange', onVisibility);
      this.stopVisibilityListener = () => document.removeEventListener('visibilitychange', onVisibility);
    }
  }

  // QUITTER LA SESSION RÉSEAU (Retour au mode standalone)
  leaveSession() {
    const wasClient = this.role === 'client';
    this.diffusionMaj = null;
    this.autoApkGitHubSyncFait = false;
    this.autoProposeConn.clear();
    this.abonnesMaj.forEach((cb) => cb(null));
    reinitialiserReceptionMaj();
    this.role = 'standalone';
    this.joinCode = null;
    this.hostLostSince = null;
    this.stopHeartbeat();
    this.stopHoteLocal();
    this.connections.forEach(conn => conn.close());
    this.connections = [];
    this.incomingChains.clear();
    this.lastClientPingAt.clear();
    this.clientVersions.clear();
    this.sentGuideIdsByConn.clear();
    this.pendingGuideSearches.forEach((resolve) => resolve([]));
    this.pendingGuideSearches.clear();
    this.pendingPinChecks.forEach((resolve) => resolve(null));
    this.pendingPinChecks.clear();
    this.pendingIfixit.forEach((resolve) => resolve(null));
    this.pendingIfixit.clear();
    this.ifixitImageListeners.clear();
    this.latestIfixitByConn.clear();
    this.pendingZim.forEach((resolve) => resolve(null));
    this.pendingZim.clear();
    this.zimImageListeners.clear();
    this.latestZimByConn.clear();
    this.notifyClientVersions();
    if (wasClient) arreterServeurTablette().catch(() => {});
    this.isConnecting = false;
    this.sessionId = '';
    this.stopClockSync();
    this.setClockOffset(0);
    // Les données restent sur cet appareil ; elles ne sont plus destinées à une session
    this.outbox = [];
    this.persistOutbox();
    this.availableHostEvents = [];
    if (this.onActiveEventsSync) this.onActiveEventsSync([]);

    // Nettoyer les paramètres de reconnexion
    localStorage.removeItem('insertech_net_role');
    localStorage.removeItem('insertech_net_session_code');
    localStorage.removeItem('insertech_net_event_id');
    localStorage.removeItem(SESSION_KEY_KEY);
    localStorage.removeItem(EVENT_NAME_KEY);
    localStorage.removeItem(TABLET_EVENT_KEY);

    this.updateStatus('Local uniquement');
  }

  private persistOutbox() {
    try {
      if (this.outbox.length > 0) localStorage.setItem(OUTBOX_KEY, JSON.stringify(this.outbox));
      else localStorage.removeItem(OUTBOX_KEY);
    } catch (e) {
      // Ignorer quota localStorage
    }
  }

  // Tablette : garder le message jusqu'à confirmation du PC principal, l'envoyer tout de suite si possible
  private sendToHost(msg: NetworkMessage) {
    const queued = { ...msg, opId: `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 9)}` } as NetworkMessage & { opId: string };
    this.outbox.push(queued);
    this.persistOutbox();
    const conn = this.connections[0];
    if (conn && conn.open) {
      try {
        conn.send(queued);
      } catch (e) {
        // Renvoyé à la reconnexion
      }
    }
  }

  // Après la synchro complète reçue du PC principal, réappliquer localement ce qu'il n'a pas encore
  // confirmé : sinon une inscription faite pendant la synchro disparaîtrait de la tablette
  private async reapplyPendingWrites() {
    for (const msg of this.outbox) {
      try {
        if (msg.type === 'DB_WRITE') {
          if (msg.action === 'put') await db.table(msg.table).put(msg.data);
          else await db.table(msg.table).delete(msg.data);
        } else if (msg.type === 'DB_BATCH_WRITE') {
          await db.table(msg.table).bulkPut(msg.items);
        }
      } catch (e) {
        console.error('Erreur de réapplication locale :', e);
      }
    }
  }

  private reapplyPendingChronoActions() {
    for (const msg of this.outbox) {
      if (msg.type === 'CHRONO_ACTION') this.applyChronoAction(msg.message);
    }
  }

  // Envoyer à un client toutes les tables des activités actives/épinglées, puis l'état des chronomètres
  // Événement dont une tablette reçoit les données : celui qu'elle a choisi, sinon celui ouvert sur le PC
  private eventForConn(conn: Lien): string {
    return this.eventByConn.get(conn.connectionId) ?? this.hostEventId ?? '';
  }

  // Événements proposés aux tablettes (onboarding) : réglages seulement, jamais de données personnelles
  private async listActiveEvents(currentId: string) {
    let pinnedIds: string[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('insertech_pinned_event_ids') || '[]');
      if (Array.isArray(parsed)) pinnedIds = parsed.filter((x) => typeof x === 'string');
    } catch {
      pinnedIds = [];
    }
    const all = await db.events.toArray();
    const liveIds = all.filter((e) => resolveEventStatus(e) === 'en_cours').map((e) => e.id);
    const ids = Array.from(new Set([currentId, this.hostEventId ?? '', ...liveIds, ...pinnedIds].filter(Boolean)));
    const listed = (await db.events.bulkGet(ids)).filter((e): e is NonNullable<typeof e> => Boolean(e));
    return listed.sort((a, b) => {
      const aLive = resolveEventStatus(a) === 'en_cours' ? 0 : 1;
      const bLive = resolveEventStatus(b) === 'en_cours' ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  // Envoyer à une tablette les tables de SON événement seulement, puis l'état des chronomètres
  private async sendInitialSync(conn: Lien, eventId: string) {
    const activeEvents = await this.listActiveEvents(eventId);
    const eventSettings = activeEvents.find((e) => e!.id === eventId) || (await db.events.get(eventId));
    const syncIds = eventId ? [eventId] : [];

    const [tickets, techs, participants, attendees, workshopNotes, guideFeedback] = await Promise.all([
      syncIds.length > 0 ? db.tickets.where('eventId').anyOf(syncIds).toArray() : Promise.resolve([]),
      syncIds.length > 0 ? db.technicians.where('eventId').anyOf(syncIds).toArray() : Promise.resolve([]),
      syncIds.length > 0 ? db.participants.where('eventId').anyOf(syncIds).toArray() : Promise.resolve([]),
      syncIds.length > 0 ? db.attendees.where('eventId').anyOf(syncIds).toArray() : Promise.resolve([]),
      db.workshopNotes.toArray().catch(() => [] as WorkshopNote[]),
      db.guideFeedback.toArray().catch(() => [] as GuideFeedback[])
    ]);

    conn.send({
      type: 'INITIAL_SYNC',
      payload: {
        event: eventSettings,
        activeEvents,
        tickets,
        technicians: techs,
        participants,
        attendees,
        workshopNotes,
        guideFeedback
      }
    });
    conn.send({
      type: 'CHRONO_ACTION',
      message: { type: 'TRACKS_STATE_SYNC', tracks: this.tracksFor(eventId), eventId }
    });
    const latestShowcase = getLatestPublicShowcaseState(eventId);
    if (latestShowcase) {
      conn.send({ type: 'PUBLIC_SHOWCASE_STATE', state: latestShowcase });
    }
    await this.pushRelevantGuidesForTickets(tickets as RepairTicket[], conn);
  }

  // Distribue uniquement les guides pertinents des tickets vers les tablettes (sans surcharger DB_DELTA)
  private async pushRelevantGuidesForTickets(tickets: RepairTicket[], targetConn?: Lien) {
    if (this.role !== 'host' || !Array.isArray(tickets) || tickets.length === 0) return;
    const targets = targetConn ? [targetConn] : this.connections.filter((c) => c.open);
    if (targets.length === 0) return;

    try {
      const allGuides = await getAllOfflineGuides();
      const relevantMap = new Map<string, OfflineRepairGuide>();
      for (const t of tickets) {
        if (!t || !t.id) continue;
        for (const g of matchOfflineGuidesForTicket(t, allGuides, 3)) {
          relevantMap.set(g.id, g);
        }
      }
      if (relevantMap.size === 0) return;
      const relevantList = Array.from(relevantMap.values());

      for (const conn of targets) {
        if (!conn.open) continue;
        let sentSet = this.sentGuideIdsByConn.get(conn.connectionId);
        if (!sentSet) {
          sentSet = new Set<string>();
          this.sentGuideIdsByConn.set(conn.connectionId, sentSet);
        }
        const unsent = relevantList.filter((g) => !sentSet!.has(g.id));
        if (unsent.length > 0) {
          conn.send({ type: 'GUIDES_SYNC', guides: unsent });
          unsent.forEach((g) => sentSet!.add(g.id));
        }
      }
    } catch (e) {
      console.warn('Erreur lors de la distribution des guides hors-ligne :', e);
    }
  }

  // Tablette : demander au PC hôte de vérifier le code. null = PC injoignable ou trop lent (repli sur la copie locale)
  async requestPinCheck(code: string, eventId?: string, timeoutMs = PIN_CHECK_TIMEOUT_MS): Promise<HostPinResult | null> {
    if (this.role !== 'client') return null;
    const conn = this.connections[0];
    if (!conn || !conn.open) return null;

    const requestId = `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<HostPinResult | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingPinChecks.delete(requestId)) resolve(null);
      }, timeoutMs);
      this.pendingPinChecks.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      try {
        conn.send({ type: 'PIN_CHECK', requestId, code, eventId });
      } catch {
        clearTimeout(timer);
        this.pendingPinChecks.delete(requestId);
        resolve(null);
      }
    });
  }

  // PC hôte : vérifier un code reçu d'une tablette, avec un compteur d'essais par tablette
  private async answerPinCheck(conn: Lien, msg: Extract<NetworkMessage, { type: 'PIN_CHECK' }>, fallbackEventId: string) {
    const key = conn.connectionId;
    const reply = (r: Omit<HostPinResult, 'type' | 'requestId'>) => {
      if (conn.open) conn.send({ type: 'PIN_RESULT', requestId: msg.requestId, ...r });
    };
    const remaining = this.pinAttempts.remainingMs(key);
    if (remaining > 0) {
      reply({ status: 'blocked', remainingMs: remaining });
      return;
    }
    const eventId = typeof msg.eventId === 'string' && msg.eventId ? msg.eventId : fallbackEventId;
    const event = eventId ? await db.events.get(eventId) : undefined;
    const ok = typeof msg.code === 'string' && (await matchesPin(msg.code, readEventPinLock(event)));
    if (ok) {
      this.pinAttempts.reset(key);
      reply({ status: 'ok' });
      return;
    }
    const failure = this.pinAttempts.fail(key);
    if (failure.blockedMs > 0) reply({ status: 'blocked', remainingMs: failure.blockedMs });
    else reply({ status: 'bad', attemptsLeft: failure.attemptsLeft });
  }

  // Tablette : demander un article ou une recherche iFixit au PC hôte. null = PC injoignable ou trop lent
  async requestIfixit(
    request: Omit<Extract<NetworkMessage, { type: 'IFIXIT_REQUEST' }>, 'type' | 'requestId'>,
    onImage?: (img: IfixitImageMessage) => void,
    timeoutMs = IFIXIT_RELAY_TIMEOUT_MS
  ): Promise<IfixitResultMessage | null> {
    if (this.role !== 'client') return null;
    const conn = this.connections[0];
    if (!conn || !conn.open) return null;

    const requestId = `ifx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    if (onImage) {
      this.ifixitImageListeners.set(requestId, onImage);
      setTimeout(() => this.ifixitImageListeners.delete(requestId), IFIXIT_LISTENER_MS);
    }
    return new Promise<IfixitResultMessage | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingIfixit.delete(requestId)) resolve(null);
      }, timeoutMs);
      this.pendingIfixit.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      try {
        conn.send({ type: 'IFIXIT_REQUEST', requestId, ...request });
      } catch {
        clearTimeout(timer);
        this.pendingIfixit.delete(requestId);
        resolve(null);
      }
    });
  }

  // Tablette : relais branché sur ifixitService (la tablette ne contacte jamais ifixit.com elle-même)
  ifixitRelay(): IfixitRelay {
    const offline = (error: string): IfixitSearchResponse => ({
      results: [],
      fromCache: false,
      staleCache: false,
      offline: true,
      usedFallbackEn: false,
      error
    });
    return {
      search: async (query, enQuery, onThumb) => {
        if (this.role !== 'client' || !this.connections[0]?.open) return offline(IFIXIT_HOST_UNREACHABLE);
        let results: IfixitGuideSummary[] | null = null;
        const early: IfixitImageMessage[] = [];
        const deliver = (img: IfixitImageMessage) => {
          const item = results?.[img.imageIndex];
          if (item && img.stepIndex === -1) onThumb?.(item.guideid, item.lang, img.dataUrl);
        };
        const r = await this.requestIfixit({ kind: 'search', query, enQuery }, (img) => {
          if (results) deliver(img);
          else early.push(img);
        });
        if (!r) return offline(IFIXIT_HOST_UNREACHABLE);
        if (!r.ok || !r.search) return offline(r.erreur || 'iFixit injoignable depuis le PC hôte.');
        results = Array.isArray(r.search.results) ? r.search.results : [];
        early.forEach(deliver);
        return { ...r.search, results };
      },
      guide: async (guideId, lang, onImage) => {
        if (this.role !== 'client' || !this.connections[0]?.open) throw new Error(IFIXIT_HOST_UNREACHABLE);
        let detail: IfixitGuideDetail | null = null;
        const early: IfixitImageMessage[] = [];
        const r = await this.requestIfixit({ kind: 'guide', guideId, lang }, (img) => {
          if (detail) onImage?.(img.stepIndex, img.imageIndex, img.dataUrl);
          else early.push(img);
        });
        if (!r) throw new Error(IFIXIT_HOST_UNREACHABLE);
        if (!r.ok || !r.guide) throw new Error(r.erreur || "Impossible d'ouvrir cet article iFixit.");
        const received: IfixitGuideDetail = r.guide;
        for (const img of early) {
          const target = received.steps[img.stepIndex]?.images[img.imageIndex];
          if (target) target.embeddedDataUrl = img.dataUrl;
        }
        detail = received;
        return received;
      }
    };
  }

  // PC hôte : interroger iFixit pour une tablette. Le texte part tout de suite, sans adresse d'image ;
  // les photos sont ensuite compressées et envoyées une à une, hors de la file des messages de la tablette.
  private async answerIfixitRequest(conn: Lien, msg: Extract<NetworkMessage, { type: 'IFIXIT_REQUEST' }>) {
    const requestId = String(msg.requestId || '').slice(0, 80);
    const reply = (r: Omit<IfixitResultMessage, 'type' | 'requestId'>) => {
      if (conn.open) conn.send({ type: 'IFIXIT_RESULT', requestId, ...r });
    };
    this.latestIfixitByConn.set(conn.connectionId, requestId);
    try {
      if (msg.kind === 'search') {
        const query = String(msg.query || '').slice(0, 200);
        const enQuery = msg.enQuery ? String(msg.enQuery).slice(0, 200) : undefined;
        const res = await searchIfixitGuides(query, { enQuery });
        const thumbs = res.results.map((r, i) => ({ stepIndex: -1, imageIndex: i, url: r.thumbnail }));
        reply({ ok: true, search: { ...res, results: res.results.map((r) => ({ ...r, thumbnail: '' })) } });
        await this.sendIfixitImages(conn, requestId, thumbs, IFIXIT_THUMB_WIDTH);
        return;
      }
      const guideId = Number(msg.guideId);
      if (!Number.isInteger(guideId) || guideId <= 0) {
        reply({ ok: false, erreur: 'Article iFixit inconnu.' });
        return;
      }
      const lang: IfixitLang = msg.lang === 'en' ? 'en' : 'fr';
      const guide = await getIfixitGuideDetail(guideId, lang);
      const jobs: { stepIndex: number; imageIndex: number; url: string }[] = [];
      const steps = guide.steps.map((step, stepIndex) => ({
        ...step,
        images: step.images.map((img, imageIndex) => {
          jobs.push({ stepIndex, imageIndex, url: img.medium || img.standard || img.thumbnail || '' });
          return { id: img.id, thumbnail: '', medium: '', standard: '' };
        })
      }));
      reply({ ok: true, guide: { ...guide, steps } });
      await this.sendIfixitImages(conn, requestId, jobs, IFIXIT_IMAGE_WIDTH);
    } catch (e) {
      reply({ ok: false, erreur: e instanceof Error ? e.message : 'iFixit injoignable depuis le PC hôte.' });
    }
  }

  private async sendIfixitImages(
    conn: Lien,
    requestId: string,
    jobs: { stepIndex: number; imageIndex: number; url: string }[],
    width: number
  ) {
    for (const job of jobs.slice(0, IFIXIT_MAX_IMAGES)) {
      // La tablette a ouvert autre chose ou s'est déconnectée : arrêter d'envoyer les photos
      if (!conn.open || this.latestIfixitByConn.get(conn.connectionId) !== requestId) return;
      if (!/^https:\/\//.test(job.url)) continue;
      const dataUrl = await compressImageToThumbnailDataUrl(job.url, width).catch(() => undefined);
      if (dataUrl && conn.open) {
        conn.send({ type: 'IFIXIT_IMAGE', requestId, stepIndex: job.stepIndex, imageIndex: job.imageIndex, dataUrl });
      }
    }
  }

  // Tablette : demandes d'archives Kiwix (.zim) relayées par le PC hôte
  async requestZim(
    request: Omit<Extract<NetworkMessage, { type: 'ZIM_REQUEST' }>, 'type' | 'requestId'>,
    onImage?: (img: ZimImageMessage) => void,
    timeoutMs = IFIXIT_RELAY_TIMEOUT_MS
  ): Promise<ZimResultMessage | null> {
    if (this.role !== 'client') return null;
    const conn = this.connections[0];
    if (!conn || !conn.open) return null;

    const requestId = `zim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    if (onImage) {
      this.zimImageListeners.set(requestId, onImage);
      setTimeout(() => this.zimImageListeners.delete(requestId), IFIXIT_LISTENER_MS);
    }
    return new Promise<ZimResultMessage | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingZim.delete(requestId)) resolve(null);
      }, timeoutMs);
      this.pendingZim.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      try {
        conn.send({ type: 'ZIM_REQUEST', requestId, ...request });
      } catch {
        clearTimeout(timer);
        this.pendingZim.delete(requestId);
        resolve(null);
      }
    });
  }

  zimRelay(): ZimRelay {
    const emptyStatus: ZimStatus = { engineAvailable: false, running: false, dir: '', archives: [] };
    return {
      status: async () => {
        if (this.role !== 'client' || !this.connections[0]?.open) return emptyStatus;
        const r = await this.requestZim({ kind: 'status' }, undefined, 5000);
        return r?.ok && r.status ? r.status : emptyStatus;
      },
      search: async (query, category = 'all') => {
        if (this.role !== 'client' || !this.connections[0]?.open) return [];
        const r = await this.requestZim({ kind: 'search', query, category }, undefined, 10_000);
        return r?.ok && Array.isArray(r.hits) ? r.hits : [];
      },
      article: async (zimId, path, onImage) => {
        if (this.role !== 'client' || !this.connections[0]?.open) {
          throw new Error(IFIXIT_HOST_UNREACHABLE);
        }
        let detail: ZimArticleDetail | null = null;
        const early: ZimImageMessage[] = [];
        const r = await this.requestZim({ kind: 'article', zimId, path }, (img) => {
          if (detail) onImage?.(img.stepIndex, img.imageIndex, img.dataUrl);
          else early.push(img);
        });
        if (!r) throw new Error(IFIXIT_HOST_UNREACHABLE);
        if (!r.ok || !r.article) throw new Error(r.erreur || "Impossible d'ouvrir cet article hors-ligne.");
        const received = r.article;
        for (const img of early) {
          const target = received.steps[img.stepIndex]?.images[img.imageIndex];
          if (target) target.embeddedDataUrl = img.dataUrl;
        }
        detail = received;
        return received;
      }
    };
  }

  private async answerZimRequest(conn: Lien, msg: Extract<NetworkMessage, { type: 'ZIM_REQUEST' }>) {
    const requestId = String(msg.requestId || '').slice(0, 80);
    const reply = (r: Omit<ZimResultMessage, 'type' | 'requestId'>) => {
      if (conn.open) conn.send({ type: 'ZIM_RESULT', requestId, ...r });
    };
    this.latestZimByConn.set(conn.connectionId, requestId);
    try {
      if (msg.kind === 'status') {
        const status = await getZimStatus();
        reply({ ok: true, status });
        return;
      }
      if (msg.kind === 'search') {
        const query = String(msg.query || '').slice(0, 200);
        const hits = await searchZimLibrary(query, msg.category || 'all');
        reply({ ok: true, hits });
        return;
      }
      const zimId = String(msg.zimId || '').trim();
      const path = String(msg.path || '').trim();
      if (!zimId || !path) {
        reply({ ok: false, erreur: 'Archive ou article Kiwix inconnu.' });
        return;
      }
      const article = await getZimArticle(zimId, path);
      const jobs: { stepIndex: number; imageIndex: number; url: string }[] = [];
      const steps = article.steps.map((step, stepIndex) => ({
        ...step,
        images: step.images.map((img, imageIndex) => {
          const mediaUrl = buildZimMediaUrl(zimId, img.path);
          if (mediaUrl) jobs.push({ stepIndex, imageIndex, url: mediaUrl });
          return { path: img.path };
        })
      }));
      reply({ ok: true, article: { ...article, steps } });
      await this.sendZimImages(conn, requestId, jobs, IFIXIT_IMAGE_WIDTH);
    } catch (e) {
      reply({ ok: false, erreur: e instanceof Error ? e.message : 'Erreur archive Kiwix sur le PC hôte.' });
    }
  }

  private async sendZimImages(
    conn: Lien,
    requestId: string,
    jobs: { stepIndex: number; imageIndex: number; url: string }[],
    width: number
  ) {
    for (const job of jobs.slice(0, IFIXIT_MAX_IMAGES)) {
      if (!conn.open || this.latestZimByConn.get(conn.connectionId) !== requestId) return;
      if (!job.url.startsWith('http://127.0.0.1:')) continue;
      const dataUrl = await compressImageToThumbnailDataUrl(job.url, width).catch(() => undefined);
      if (dataUrl && conn.open) {
        conn.send({ type: 'ZIM_IMAGE', requestId, stepIndex: job.stepIndex, imageIndex: job.imageIndex, dataUrl });
      }
    }
  }

  // Tablette : interroger à la demande la bibliothèque locale du Laptop serveur via LAN
  async searchHostGuides(query: string, ticketId?: string): Promise<OfflineRepairGuide[]> {
    if (this.role !== 'client') return [];
    const conn = this.connections[0];
    if (!conn || !conn.open) return [];

    const requestId = `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<OfflineRepairGuide[]>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingGuideSearches.delete(requestId)) resolve([]);
      }, 3000);

      this.pendingGuideSearches.set(requestId, (guides) => {
        clearTimeout(timer);
        resolve(guides);
      });

      try {
        conn.send({ type: 'REQUEST_GUIDE_SEARCH', requestId, query, ticketId });
      } catch {
        clearTimeout(timer);
        this.pendingGuideSearches.delete(requestId);
        resolve([]);
      }
    });
  }

  // L'hôte a ouvert une autre activité : la session la partage désormais et les tablettes basculent dessus.
  // Sans cela, les tablettes restaient sur l'activité du démarrage de la session et leurs chronos
  // n'apparaissaient pas sur le PC principal.
  async setHostEvent(eventId: string) {
    if (this.role !== 'host' || this.hostEventId === eventId) return;
    this.hostEventId = eventId;
    this.setActiveTracksEvent(eventId);
    localStorage.setItem('insertech_net_event_id', eventId);
    for (const conn of this.connections) {
      // Une tablette inscrite à un autre événement reste sur le sien
      if (conn.open && !this.eventByConn.has(conn.connectionId)) {
        try {
          await this.sendInitialSync(conn, eventId);
        } catch (e) {
          console.error("Erreur d'envoi de l'activité aux tablettes :", e);
        }
      }
    }
  }

  // TRAITER LES MESSAGES ENTRANTS (Master & Clients)
  private async handleIncomingData(conn: Lien, msg: NetworkMessage, eventId: string) {
    if (estMessageMaj(msg)) {
      if (this.role === 'host') {
        this.lastClientPingAt.set(conn.connectionId, Date.now());
        this.diffusionMaj?.recevoir(conn, msg);
      } else if (this.role === 'client') {
        await recevoirMajTablette(conn, msg, {
          natif: getNatifMaj(),
          versionCodeActuel: () => versionCodeDe(getAppVersion()) ?? 0,
          verrouillee: () => readLocked(),
          estSurEcranArrivee: () => this.surEcranArrivee,
          avantInstallation: async () => {
            await sauvegarderMaintenant();
            await this.attendreFileVide();
          },
          informer: (texte) => this.onMajTablette?.(texte)
        });
      }
      return;
    }
    if (this.role === 'host') {
      // --- PARTIE HÔTE / MASTER (Source de vérité) ---
      this.lastClientPingAt.set(conn.connectionId, Date.now());
      switch (msg.type) {
        case 'PING':
          conn.send({ type: 'PONG' });
          break;

        case 'CLOCK_PING':
          conn.send({ type: 'CLOCK_PONG', t0: msg.t0, hostTime: Date.now() });
          break;

        case 'PIN_CHECK':
          await this.answerPinCheck(conn, msg, eventId);
          break;

        case 'IFIXIT_REQUEST':
          // Sans attendre : iFixit peut prendre plusieurs secondes, les écritures de la tablette passent avant
          void this.answerIfixitRequest(conn, msg);
          break;

        case 'ZIM_REQUEST':
          void this.answerZimRequest(conn, msg);
          break;

        case 'REQUEST_INITIAL_SYNC':
          if (typeof msg.version === 'string' && msg.version.trim()) {
            const cleanVer = normalizeVersion(msg.version) || msg.version.trim();
            this.clientVersions.set(conn.connectionId, cleanVer);
            this.notifyClientVersions();
            this.diffusionMaj?.versionSignalee(conn, cleanVer);
            this.tenterMajAutoTablette(conn, cleanVer);
          }
          if (typeof msg.eventId === 'string' && msg.eventId && (await db.events.get(msg.eventId))) {
            this.eventByConn.set(conn.connectionId, msg.eventId);
          }
          await this.sendInitialSync(conn, this.eventForConn(conn));
          break;

        case 'SELECT_EVENT':
          if (typeof msg.eventId === 'string' && msg.eventId && (await db.events.get(msg.eventId))) {
            this.eventByConn.set(conn.connectionId, msg.eventId);
            await this.sendInitialSync(conn, msg.eventId);
          }
          break;

        case 'DB_WRITE':
          // Écrire la modification reçue d'un client dans le Dexie.js local du Master
          try {
            const table = db.table(msg.table);
            const rowEventId = await this.eventIdOfWrite(msg.table, msg.action, msg.data);
            if (!this.writeAllowed(msg.table, msg.action, msg.data, rowEventId, eventId)) {
              // Écriture visant un autre événement que celui de la tablette : ignorée (accusée pour vider sa file)
              console.warn(`Écriture refusée : ${msg.table} hors de l'événement de la tablette.`);
              this.acknowledge(conn, msg.opId);
              break;
            }
            if (msg.action === 'put') {
              await table.put(msg.data);
            } else if (msg.action === 'delete') {
              await table.delete(msg.data); // data contient l'id dans ce cas
            }

            notifySync(); // Notifier les onglets locaux du Master

            // Diffuser le delta atomique aux AUTRES tablettes (toutes si événement, sinon même événement)
            this.broadcastExcept(conn, {
              type: 'DB_DELTA',
              table: msg.table,
              action: msg.action,
              data: msg.data,
              eventId: rowEventId ?? undefined
            });
            if (msg.table === 'events') {
              const activeEvents = await this.listActiveEvents(this.hostEventId || '');
              this.availableHostEvents = activeEvents;
              if (this.onActiveEventsSync) this.onActiveEventsSync(activeEvents);
            }
            if (msg.table === 'tickets' && msg.action === 'put' && msg.data) {
              void this.pushRelevantGuidesForTickets([msg.data as RepairTicket]);
            }
          } catch (e) {
            console.error('Erreur lors de la réplication DB_WRITE sur le Master:', e);
          }
          this.acknowledge(conn, msg.opId);
          break;

        case 'DB_BATCH_WRITE':
          // Écriture par lot transactionnelle reçue d'un client
          try {
            const table = db.table(msg.table);
            const items = Array.isArray(msg.items)
              ? msg.items.filter((it: any) => !eventId || !EVENT_TABLES.has(msg.table) || it?.eventId === eventId)
              : [];
            if (items.length > 0) {
              await table.bulkPut(items);
              notifySync();
              this.broadcastExcept(conn, {
                type: 'DB_BATCH_WRITE',
                table: msg.table,
                items
              });
              if (msg.table === 'tickets') {
                void this.pushRelevantGuidesForTickets(items as RepairTicket[]);
              }
            }
          } catch (e) {
            console.error('Erreur lors de la réplication DB_BATCH_WRITE sur le Master:', e);
          }
          this.acknowledge(conn, msg.opId);
          break;

        case 'CHRONO_ACTION': {
          // Le Master valide (ou réattribue dynamiquement si autoAllocate) puis route à tout le monde
          const actionEventId = ('eventId' in msg.message && msg.message.eventId) || eventId;
          const verdict = this.validateChronoAction(msg.message, actionEventId);
          if (verdict.ok === false) {
            if (conn.open) {
              conn.send({ type: 'CHRONO_REJECTED', actionType: msg.message.type, trackId: verdict.trackId, reason: verdict.reason });
              // Rétablir l'état réel des pistes sur la tablette, qui avait appliqué son action d'avance
              conn.send({
                type: 'CHRONO_ACTION',
                message: { type: 'TRACKS_STATE_SYNC', tracks: this.tracksFor(actionEventId), eventId: actionEventId }
              });
            }
            this.acknowledge(conn, msg.opId);
            break;
          }
          this.applyChronoAction(verdict.action, true, actionEventId);
          if (verdict.action.type === 'JUDGE_CLAIM' && verdict.action.judgeId) {
            const set = this.judgeIdsByConn.get(conn.connectionId) ?? new Set<string>();
            set.add(verdict.action.judgeId);
            this.judgeIdsByConn.set(conn.connectionId, set);
          } else if (
            verdict.action.type === 'TRACK_ASSIGN' &&
            verdict.action.judgeId &&
            verdict.action.judgeId !== 'bassin'
          ) {
            const set = this.judgeIdsByConn.get(conn.connectionId) ?? new Set<string>();
            set.add(verdict.action.judgeId);
            this.judgeIdsByConn.set(conn.connectionId, set);
          }
          this.broadcastExcept(conn, { type: 'CHRONO_ACTION', message: verdict.action });
          if (verdict.action !== msg.message && conn.open) {
            // Réservation partielle ou réattribution automatique : la tablette reçoit l'état exact
            conn.send({
              type: 'CHRONO_ACTION',
              message: { type: 'TRACKS_STATE_SYNC', tracks: this.tracksFor(actionEventId), eventId: actionEventId }
            });
          }
          this.acknowledge(conn, msg.opId);
          break;
        }

        case 'REQUEST_GUIDE_SEARCH': {
          try {
            const allGuides = await getAllOfflineGuides();
            let guides: OfflineRepairGuide[];
            if (msg.query && msg.query.trim()) {
              guides = searchOfflineGuidesLibrary(msg.query, allGuides).slice(0, 8);
            } else if (msg.ticketId) {
              const t = await db.tickets.get(msg.ticketId);
              guides = t ? matchOfflineGuidesForTicket(t, allGuides, 6) : allGuides.slice(0, 6);
            } else {
              guides = allGuides.slice(0, 6);
            }
            if (conn.open) {
              conn.send({ type: 'GUIDE_SEARCH_RESULTS', requestId: msg.requestId, guides });
            }
          } catch {
            if (conn.open) {
              conn.send({ type: 'GUIDE_SEARCH_RESULTS', requestId: msg.requestId, guides: [] });
            }
          }
          break;
        }

        case 'PUBLIC_SHOWCASE_STATE':
          if (msg.state?.eventId === eventId) {
            applyRemotePublicShowcaseState(msg.state);
            this.broadcastExcept(conn, msg);
          }
          break;

        case 'PUBLIC_SHOWCASE_REQUEST': {
          const reqEventId = msg.eventId === eventId ? msg.eventId : eventId;
          const cached = getLatestPublicShowcaseState(reqEventId);
          if (cached && conn.open) {
            conn.send({ type: 'PUBLIC_SHOWCASE_STATE', state: cached });
          } else {
            requestPublicShowcaseState(reqEventId);
          }
          break;
        }
      }
    } else if (this.role === 'client') {
      // --- PARTIE CLIENT ---
      switch (msg.type) {
        case 'PONG':
          this.hostAnswersPing = true;
          break;

        case 'ACK':
          if (this.outbox.some((m) => m.opId === msg.opId)) {
            this.outbox = this.outbox.filter((m) => m.opId !== msg.opId);
            this.persistOutbox();
          }
          break;

        case 'CLOCK_PONG':
          this.handleClockPong(msg.t0, msg.hostTime);
          break;

        case 'INITIAL_SYNC': {
          // Remplacer l'IndexedDB locale par celle du Master
          const importedEvent = msg.payload.event;
          const syncedEvents: any[] =
            Array.isArray(msg.payload.activeEvents) && msg.payload.activeEvents.length > 0
              ? msg.payload.activeEvents
              : importedEvent
                ? [importedEvent]
                : [];
          this.availableHostEvents = syncedEvents;
          // Seules les données de l'événement reçu sont remplacées ; un ancien événement reste jusqu'à la fin de la journée
          const targetEventIds = importedEvent?.id ? [importedEvent.id] : eventId ? [eventId] : [];
          const previousEventId = localStorage.getItem('insertech_active_event_id');
          if (importedEvent?.id && previousEventId && previousEventId !== importedEvent.id) {
            this.markForPurge(previousEventId);
          }

          await db.transaction(
            'rw',
            [
              db.events,
              db.tickets,
              db.technicians,
              db.participants,
              db.attendees,
              db.workshopNotes,
              db.guideFeedback
            ],
            async () => {
              for (const evt of syncedEvents) {
                if (evt) await db.events.put(evt);
              }

              if (targetEventIds.length > 0) {
                await db.tickets.where('eventId').anyOf(targetEventIds).delete();
                await db.technicians.where('eventId').anyOf(targetEventIds).delete();
                await db.participants.where('eventId').anyOf(targetEventIds).delete();
                await db.attendees.where('eventId').anyOf(targetEventIds).delete();
              }

              if (msg.payload.tickets.length > 0) await db.tickets.bulkPut(msg.payload.tickets);
              if (msg.payload.technicians.length > 0) await db.technicians.bulkPut(msg.payload.technicians);
              if (msg.payload.participants.length > 0) await db.participants.bulkPut(msg.payload.participants);
              if (msg.payload.attendees.length > 0) await db.attendees.bulkPut(msg.payload.attendees);
              if (Array.isArray(msg.payload.workshopNotes) && msg.payload.workshopNotes.length > 0) {
                await db.workshopNotes.bulkPut(msg.payload.workshopNotes);
              }
              if (Array.isArray(msg.payload.guideFeedback) && msg.payload.guideFeedback.length > 0) {
                await db.guideFeedback.bulkPut(msg.payload.guideFeedback);
              }
            }
          );
          await this.reapplyPendingWrites();

          if (importedEvent) {
            localStorage.setItem('insertech_active_event_id', importedEvent.id);
            this.setActiveTracksEvent(importedEvent.id);
          }
          if (this.onActiveEventsSync) this.onActiveEventsSync(syncedEvents);
          notifySync(); // Recharger les composants locaux React
          break;
        }

        case 'DB_DELTA':
          // Réception d'un delta atomique unitaire (O(1))
          try {
            const deltaTable = db.table(msg.table);
            if (msg.action === 'put') {
              await deltaTable.put(msg.data);
            } else if (msg.action === 'delete') {
              await deltaTable.delete(msg.data);
            }
            if (msg.table === 'events') {
              const events = await db.events.toArray();
              this.availableHostEvents = events;
              if (this.onActiveEventsSync) this.onActiveEventsSync(events);
            }
            notifySync();
          } catch (e) {
            console.error('Erreur DB_DELTA client:', e);
          }
          break;

        case 'DB_BATCH_WRITE':
          // Réception d'un lot d'écritures
          try {
            const batchTable = db.table(msg.table);
            if (Array.isArray(msg.items) && msg.items.length > 0) {
              await batchTable.bulkPut(msg.items);
              notifySync();
            }
          } catch (e) {
            console.error('Erreur DB_BATCH_WRITE client:', e);
          }
          break;

        case 'DB_SYNC':
          // Synchroniser une table spécifique avec les données du Master (fallback)
          await db.transaction('rw', db.table(msg.table), async () => {
            await db.table(msg.table).where('eventId').equals(eventId).delete();
            if (msg.data.length > 0) {
              await db.table(msg.table).bulkPut(msg.data);
            }
          });
          notifySync();
          break;

        case 'CHRONO_ACTION':
          // Appliquer l'action de chronométrage reçue du Master
          this.applyChronoAction(msg.message, true, eventId);
          // L'état complet des pistes ne contient pas encore les actions de cette tablette en attente
          if (msg.message.type === 'TRACKS_STATE_SYNC') this.reapplyPendingChronoActions();
          break;

        case 'GUIDES_SYNC':
          if (Array.isArray(msg.guides) && msg.guides.length > 0) {
            await db.repairGuides.bulkPut(msg.guides);
            notifySync();
          }
          break;

        case 'IFIXIT_RESULT': {
          const resolve = this.pendingIfixit.get(msg.requestId);
          if (resolve) {
            this.pendingIfixit.delete(msg.requestId);
            resolve(msg);
          }
          break;
        }

        case 'IFIXIT_IMAGE':
          if (typeof msg.dataUrl === 'string' && msg.dataUrl.startsWith('data:image/')) {
            this.ifixitImageListeners.get(msg.requestId)?.(msg);
          }
          break;

        case 'ZIM_RESULT': {
          const resolve = this.pendingZim.get(msg.requestId);
          if (resolve) {
            this.pendingZim.delete(msg.requestId);
            resolve(msg);
          }
          break;
        }

        case 'ZIM_IMAGE':
          if (typeof msg.dataUrl === 'string' && msg.dataUrl.startsWith('data:image/')) {
            this.zimImageListeners.get(msg.requestId)?.(msg);
          }
          break;

        case 'CHRONO_REJECTED':
          this.onChronoRejected?.({ actionType: msg.actionType, trackId: msg.trackId, reason: msg.reason });
          break;

        case 'PUBLIC_SHOWCASE_STATE':
          applyRemotePublicShowcaseState(msg.state);
          break;

        case 'PUBLIC_SHOWCASE_REQUEST':
          requestPublicShowcaseState(msg.eventId);
          break;

        case 'PIN_RESULT': {
          const resolve = this.pendingPinChecks.get(msg.requestId);
          if (resolve) {
            this.pendingPinChecks.delete(msg.requestId);
            resolve(msg);
          }
          break;
        }

        case 'GUIDE_SEARCH_RESULTS': {
          const guides = Array.isArray(msg.guides) ? msg.guides : [];
          if (guides.length > 0) {
            await db.repairGuides.bulkPut(guides);
            notifySync();
          }
          const resolve = this.pendingGuideSearches.get(msg.requestId);
          if (resolve) {
            this.pendingGuideSearches.delete(msg.requestId);
            resolve(guides);
          }
          break;
        }
      }
    }
  }

  private acknowledge(conn: Lien, opId: string | undefined) {
    if (opId && conn.open) conn.send({ type: 'ACK', opId });
  }

  subscribeTracksSync(listener: (tracks: Record<number, TrackState>) => void): () => void {
    this.tracksSyncListeners.add(listener);
    return () => {
      this.tracksSyncListeners.delete(listener);
    };
  }

  private emitTracksSync() {
    const snapshot = { ...this.tracksState };
    if (this.onTracksSync) this.onTracksSync(snapshot);
    for (const listener of this.tracksSyncListeners) {
      try {
        listener(snapshot);
      } catch (e) {
        console.error('Erreur listener tracksSync :', e);
      }
    }
  }

  getTracksForEvent(eventId?: string | null): Record<number, TrackState> {
    const key = eventId && eventId.trim() ? eventId.trim() : this.activeTracksEventId;
    if (!this.tracksByEvent[key]) {
      this.tracksByEvent[key] = this.createEmptyTracks();
    }
    return this.tracksByEvent[key];
  }

  setActiveTracksEvent(eventId: string) {
    if (!eventId || !eventId.trim()) return;
    const prev = this.activeTracksEventId;
    this.activeTracksEventId = eventId.trim();
    this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
    if (prev !== this.activeTracksEventId) {
      this.persistTracksState();
      this.emitTracksSync();
    }
  }

  private eventIdOfChronoAction(action: SyncMessage, fallbackEventId?: string): string {
    if ('eventId' in action && typeof action.eventId === 'string' && action.eventId.trim()) {
      return action.eventId.trim();
    }
    if (action.type === 'TRACKS_STATE_SYNC' && action.tracks) {
      const found = Object.values(action.tracks).find((t) => t?.eventId)?.eventId;
      if (found) return found;
    }
    if (fallbackEventId && fallbackEventId.trim()) return fallbackEventId.trim();
    return this.activeTracksEventId;
  }

  // ÉMETTRE UNE ACTION DE CHRONO / RAFFLE
  sendChronoAction(action: SyncMessage): { ok: boolean; trackId?: number; reason?: string } {
    const eventId = this.eventIdOfChronoAction(action);
    if (this.role === 'host' || this.role === 'standalone') {
      // Hôte et mode autonome appliquent exactement les mêmes règles d'attribution dynamique
      const verdict = this.validateChronoAction(action, eventId);
      if (verdict.ok === false) {
        this.onChronoRejected?.({ actionType: action.type, trackId: verdict.trackId, reason: verdict.reason });
        return { ok: false, trackId: verdict.trackId, reason: verdict.reason };
      }
      action = verdict.action;
    } else if (this.role === 'client' && action.type === 'TRACK_ASSIGN' && action.autoAllocate && action.participantId) {
      // Sur tablette : choisir localement la 1re piste libre si la piste demandée est prise (le PC tranchera en cas de course)
      const assignAction = action;
      const tracks = this.getTracksForEvent(eventId);
      const juge = assignAction.judgeId && assignAction.judgeId !== 'bassin' ? assignAction.judgeId : null;
      const requested = tracks[assignAction.trackId];
      const requestedFree =
        requested &&
        (!requested.participantId || requested.participantId === assignAction.participantId) &&
        !requested.isRunning &&
        (!requested.ownerJudgeId || !juge || requested.ownerJudgeId === juge);
      if (!requestedFree) {
        const free = Object.values(tracks)
          .sort((a, b) => a.trackId - b.trackId)
          .find(
            (cand) =>
              (!cand.participantId || cand.participantId === assignAction.participantId) &&
              !cand.isRunning &&
              (!cand.ownerJudgeId || !juge || cand.ownerJudgeId === juge)
          );
        if (!free) {
          this.onChronoRejected?.({ actionType: assignAction.type, trackId: assignAction.trackId, reason: 'occupee' });
          return { ok: false, trackId: assignAction.trackId, reason: 'occupee' };
        }
        action = { ...assignAction, trackId: free.trackId };
      }
    }
    this.applyChronoAction(action, true, eventId);
    if (this.role === 'host') {
      this.broadcast({ type: 'CHRONO_ACTION', message: action });
    } else if (this.role === 'client') {
      // Les pistes sont rejouées après une coupure ; un tirage ou une célébration périmés ne le sont pas
      if (action.type === 'PEER_CELEBRATION' || action.type === 'RAFFLE_START' || action.type === 'RAFFLE_RESET') {
        const conn = this.connections[0];
        if (conn && conn.open) conn.send({ type: 'CHRONO_ACTION', message: action });
      } else {
        this.sendToHost({ type: 'CHRONO_ACTION', message: action });
      }
    }
    return { ok: true, trackId: 'trackId' in action ? action.trackId : undefined };
  }

  private persistTracksState() {
    try {
      localStorage.setItem('insertech_tracks_by_event', JSON.stringify(this.tracksByEvent));
      localStorage.setItem('insertech_tracks_state', JSON.stringify(this.tracksState));
    } catch (e) {
      // Ignorer quota localStorage
    }
    if (this.onActivityStateChange) {
      this.onActivityStateChange();
    }
  }

  // APPLIQUER CHRONO EN LOCAL
  private applyChronoAction(action: SyncMessage, broadcastLocal: boolean = true, fallbackEventId?: string) {
    if (broadcastLocal && this.chronoChannel) {
      try {
        this.chronoChannel.postMessage({ type: 'LOCAL_CHRONO_ACTION', action });
      } catch (e) {
        // Ignorer
      }
    }

    const targetEventId = this.eventIdOfChronoAction(action, fallbackEventId);
    const tracks = this.getTracksForEvent(targetEventId);

    if (action.type === 'TRACKS_STATE_SYNC') {
      const base = this.createEmptyTracks();
      for (const [k, t] of Object.entries(action.tracks || {})) {
        const id = Number(k);
        if (base[id] && t) base[id] = { ...base[id], ...t };
      }
      this.tracksByEvent[targetEventId] = base;
      this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
      this.persistTracksState();
      this.emitTracksSync();
    } else if (action.type === 'TRACK_ASSIGN') {
      const track = tracks[action.trackId];
      if (track) {
        track.participantId = action.participantId;
        track.participantName = action.participantName;
        track.eventId = action.participantId ? action.eventId ?? targetEventId : null;
        track.judgeId = action.participantId ? action.judgeId ?? null : null;
        track.judgeName = action.participantId ? action.judgeName ?? null : null;
        if (!action.participantId) {
          track.ownerJudgeId = null;
          track.ownerJudgeName = null;
        }
        track.isRunning = false;
        track.startTime = null;
        track.elapsedBeforeStart = 0;
        track.penaltyMs = 0;
        tracks[action.trackId] = { ...track };
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'JUDGE_CLAIM') {
      let changed = false;
      for (const trackId of action.trackIds) {
        const track = tracks[trackId];
        if (track && (!track.ownerJudgeId || track.ownerJudgeId === action.judgeId)) {
          tracks[trackId] = { ...track, ownerJudgeId: action.judgeId, ownerJudgeName: action.judgeName };
          changed = true;
        }
      }
      if (changed) {
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'TRACK_RELEASE') {
      const track = tracks[action.trackId];
      if (track) {
        tracks[action.trackId] = { ...track, ownerJudgeId: null, ownerJudgeName: null };
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'TIMER_START') {
      const track = tracks[action.trackId];
      if (track) {
        track.isRunning = true;
        track.startTime = action.startTime;
        track.elapsedBeforeStart = action.elapsedBeforeStart;
        if (typeof action.penaltyMs === 'number') {
          track.penaltyMs = action.penaltyMs;
        }
        tracks[action.trackId] = { ...track };
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'TIMER_START_BATCH') {
      let changed = false;
      for (const trackId of action.trackIds) {
        const track = tracks[trackId];
        if (track && track.participantId && !track.isRunning) {
          track.isRunning = true;
          track.startTime = action.startTime;
          tracks[trackId] = { ...track };
          changed = true;
        }
      }
      if (changed) {
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'TIMER_STOP') {
      const track = tracks[action.trackId];
      if (track) {
        track.isRunning = false;
        track.startTime = null;
        track.elapsedBeforeStart = action.elapsed;
        if (typeof action.penaltyMs === 'number') {
          track.penaltyMs = action.penaltyMs;
        }
        tracks[action.trackId] = { ...track };
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'TIMER_RESET') {
      const track = tracks[action.trackId];
      if (track) {
        track.isRunning = false;
        track.startTime = null;
        track.elapsedBeforeStart = 0;
        track.penaltyMs = 0;
        tracks[action.trackId] = { ...track };
        this.tracksState = this.getTracksForEvent(this.activeTracksEventId);
        this.persistTracksState();
        this.emitTracksSync();
      }
    } else if (action.type === 'PEER_CELEBRATION') {
      if (this.onCelebration) this.onCelebration(action.payload);
    } else if (action.type === 'RAFFLE_START' || action.type === 'RAFFLE_RESET') {
      if (this.onRaffleAction) this.onRaffleAction(action);
    }
  }

  // APPELÉ POUR PROPAGER UNE ÉCRITURE VERS LE MASTER (OU DIRECTEMENT SI HÔTE)
  async writeToDatabase(table: string, action: 'put' | 'delete', data: any) {
    // 1. Toujours persister immédiatement dans l'IndexedDB locale (Master, Client ou Standalone)
    const t = db.table(table);
    const rowEventId = this.role === 'host' ? await this.eventIdOfWrite(table, action, data) : null;
    if (action === 'put') {
      await t.put(data);
    } else if (action === 'delete') {
      await t.delete(data);
    }
    notifySync();

    // 2. Propager sur le réseau P2P selon le rôle
    if (this.role === 'client') {
      this.sendToHost({ type: 'DB_WRITE', table, action, data });
    } else if (this.role === 'host') {
      // Si Master, diffuser le delta atomique aux clients (O(1) au lieu de O(N))
      this.broadcast({
        type: 'DB_DELTA',
        table,
        action,
        data,
        eventId: rowEventId ?? undefined
      });
      if (table === 'tickets' && action === 'put' && data) {
        void this.pushRelevantGuidesForTickets([data as RepairTicket]);
      }
    }
  }

  // ÉCRITURE PAR LOT TRANSACTIONNELLE (OPTIMISATION POUR IMPORTATIONS MASSIFS)
  async writeBatchToDatabase(table: string, items: any[]) {
    if (!items || items.length === 0) return;

    const t = db.table(table);
    await t.bulkPut(items);
    notifySync();

    if (this.role === 'client') {
      this.sendToHost({ type: 'DB_BATCH_WRITE', table, items });
    } else if (this.role === 'host') {
      this.broadcast({
        type: 'DB_BATCH_WRITE',
        table,
        items
      });
    }
  }

  // DIFFUSER UN MESSAGE À TOUS LES CLIENTS (Master)
  broadcast(msg: NetworkMessage) {
    this.broadcastExcept(null, msg);
  }

  // DIFFUSER À TOUS LES CLIENTS SAUF L'ÉMETTEUR
  // Chaque tablette ne reçoit que ce qui concerne son événement (Loi 25)
  broadcastExcept(excludeConn: Lien | null, msg: NetworkMessage) {
    this.connections.forEach((conn) => {
      if (!conn.open || (excludeConn && conn.connectionId === excludeConn.connectionId)) return;
      const filtered = this.filterForEvent(msg, this.eventForConn(conn));
      if (filtered) conn.send(filtered);
    });
  }

  // Version du message réservée à un événement ; null = rien à envoyer à cette tablette
  private filterForEvent(msg: NetworkMessage, connEventId: string): NetworkMessage | null {
    if (msg.type === 'DB_DELTA') {
      if (!EVENT_TABLES.has(msg.table)) return msg;
      return msg.eventId && msg.eventId === connEventId ? msg : null;
    }
    if (msg.type === 'DB_BATCH_WRITE') {
      if (!EVENT_TABLES.has(msg.table)) return msg;
      const items = (msg.items || []).filter((it: any) => it?.eventId === connEventId);
      return items.length > 0 ? { ...msg, items } : null;
    }
    if (msg.type === 'CHRONO_ACTION') {
      const action = msg.message;
      const actionEventId = 'eventId' in action && typeof action.eventId === 'string' ? action.eventId : undefined;
      if (actionEventId && actionEventId !== connEventId) {
        return null;
      }
      if (action.type === 'TRACKS_STATE_SYNC') {
        return { ...msg, message: { ...action, tracks: this.tracksFor(connEventId), eventId: connEventId } };
      }
    }
    if (msg.type === 'PUBLIC_SHOWCASE_STATE') {
      return msg.state?.eventId === connEventId ? msg : null;
    }
    return msg;
  }

  // PC hôte : attribution dynamique à la demande et résolution des collisions sans bloquer le juge.
  private validateChronoAction(
    action: SyncMessage,
    fallbackEventId?: string
  ): { ok: true; action: SyncMessage } | { ok: false; trackId?: number; reason: 'occupee' | 'autre_juge' | 'reservation' } {
    const targetEventId = this.eventIdOfChronoAction(action, fallbackEventId);
    const tracks = this.getTracksForEvent(targetEventId);

    if (action.type === 'JUDGE_CLAIM') {
      const granted = (action.trackIds || []).filter((id) => {
        const t = tracks[id];
        return t && (t.ownerJudgeId === action.judgeId || (!t.ownerJudgeId && !t.participantId));
      });
      if (granted.length > 0) {
        return { ok: true, action: granted.length === action.trackIds.length ? action : { ...action, trackIds: granted } };
      }
      const hasAnyFreeTrack = Object.values(tracks).some((t) => t && !t.ownerJudgeId && !t.participantId);
      if (hasAnyFreeTrack) {
        return { ok: false, trackId: action.trackIds?.[0], reason: 'reservation' };
      }
      const connectedJudges = new Set<string>();
      for (const set of this.judgeIdsByConn.values()) {
        for (const id of set) connectedJudges.add(id);
      }
      const reclaimable = Object.values(tracks)
        .filter((t) => t && !t.participantId && !t.isRunning)
        .sort((a, b) => {
          const aConnected = a.ownerJudgeId && connectedJudges.has(a.ownerJudgeId) ? 1 : 0;
          const bConnected = b.ownerJudgeId && connectedJudges.has(b.ownerJudgeId) ? 1 : 0;
          if (aConnected !== bConnected) return aConnected - bConnected;
          return a.trackId - b.trackId;
        })
        .slice(0, Math.max(1, action.trackIds?.length || 1));
      if (reclaimable.length === 0) {
        return { ok: false, trackId: action.trackIds?.[0], reason: 'reservation' };
      }
      for (const t of reclaimable) {
        tracks[t.trackId] = { ...t, ownerJudgeId: null, ownerJudgeName: null };
      }
      if (targetEventId === this.activeTracksEventId) this.tracksState = tracks;
      return { ok: true, action: { ...action, trackIds: reclaimable.map((t) => t.trackId) } };
    }
    if (action.type === 'TRACK_ASSIGN') {
      if (!action.participantId) {
        return { ok: true, action };
      }
      const alreadySeated = Object.values(tracks).find(
        (tr) => tr.participantId === action.participantId && tr.trackId !== action.trackId
      );
      if (alreadySeated) {
        return { ok: false, trackId: alreadySeated.trackId, reason: 'occupee' };
      }
      const t = tracks[action.trackId];
      const juge = action.judgeId && action.judgeId !== 'bassin' ? action.judgeId : null;
      const trackAvailable = Boolean(
        t &&
          (!juge || !t.ownerJudgeId || t.ownerJudgeId === juge) &&
          (!t.participantId || t.participantId === action.participantId) &&
          !t.isRunning
      );
      if (trackAvailable) {
        return { ok: true, action };
      }
      if (action.autoAllocate) {
        const fallback = Object.values(tracks)
          .sort((a, b) => a.trackId - b.trackId)
          .find(
            (cand) =>
              (!cand.participantId || cand.participantId === action.participantId) &&
              !cand.isRunning &&
              (!cand.ownerJudgeId || !juge || cand.ownerJudgeId === juge)
          );
        if (fallback) {
          return { ok: true, action: { ...action, trackId: fallback.trackId } };
        }
        return { ok: false, trackId: action.trackId, reason: 'occupee' };
      }
      if (!t) return { ok: false, trackId: action.trackId, reason: 'occupee' };
      if (juge && t.ownerJudgeId && t.ownerJudgeId !== juge) return { ok: false, trackId: action.trackId, reason: 'autre_juge' };
      return { ok: false, trackId: action.trackId, reason: 'occupee' };
    }
    return { ok: true, action };
  }

  // État des pistes isolé par événement (aucune collision entre événements distincts)
  private tracksFor(eventId: string, tracks?: Record<number, TrackState>): Record<number, TrackState> {
    if (tracks && tracks !== this.tracksState) {
      return { ...tracks };
    }
    return { ...this.getTracksForEvent(eventId) };
  }

  // Événement d'une écriture : champ eventId de la ligne, ou de la ligne existante pour une suppression
  private async eventIdOfWrite(table: string, action: 'put' | 'delete', data: any): Promise<string | null> {
    if (!EVENT_TABLES.has(table)) return table === 'events' ? (action === 'put' ? data?.id : data) ?? null : null;
    if (action === 'put') return typeof data?.eventId === 'string' ? data.eventId : null;
    try {
      const row: any = await db.table(table).get(data);
      return typeof row?.eventId === 'string' ? row.eventId : null;
    } catch {
      return null;
    }
  }

  // Une tablette n'écrit que dans son événement ; l'admin mobile peut créer/configurer des fiches `events` valides
  private writeAllowed(table: string, action: 'put' | 'delete', data: any, rowEventId: string | null, connEventId: string): boolean {
    if (!connEventId) return true;
    if (table === 'events') {
      if (action === 'put' && data && typeof data.id === 'string' && typeof data.name === 'string' && typeof data.type === 'string') {
        return true;
      }
      return rowEventId === connEventId;
    }
    if (!EVENT_TABLES.has(table)) return true;
    if (action === 'delete' && rowEventId === null) return true; // ligne déjà absente : rien à protéger
    return rowEventId === connEventId && (action === 'delete' || data?.eventId === connEventId);
  }

  // --- Tablette : choix de l'événement et effacement des anciens après leur journée ---

  // Tablette : s'inscrire à un événement du PC hôte (onboarding ou retour à une session active)
  selectEvent(eventId: string) {
    if (!eventId) return;
    const previous = this.readTabletEvent();
    if (previous && previous !== eventId) this.markForPurge(previous);
    try {
      localStorage.setItem(TABLET_EVENT_KEY, eventId);
    } catch {
      // Stockage indisponible : l'événement sera redemandé
    }
    if (this.role === 'client' && this.isLinkedToHost()) {
      try {
        this.connections[0].send({ type: 'SELECT_EVENT', eventId });
      } catch {
        // Liaison perdue : REQUEST_INITIAL_SYNC renverra l'événement à la reconnexion
      }
    }
  }

  private readTabletEvent(): string | null {
    try {
      return localStorage.getItem(TABLET_EVENT_KEY);
    } catch {
      return null;
    }
  }

  private readPurgeList(): Record<string, string> {
    try {
      const parsed = JSON.parse(localStorage.getItem(PURGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  private writePurgeList(list: Record<string, string>) {
    try {
      if (Object.keys(list).length === 0) localStorage.removeItem(PURGE_KEY);
      else localStorage.setItem(PURGE_KEY, JSON.stringify(list));
    } catch {
      // Ignorer
    }
  }

  // Les données d'un ancien événement restent sur la tablette jusqu'à la fin de la journée
  private markForPurge(eventId: string, now = Date.now()) {
    const list = this.readPurgeList();
    if (!list[eventId]) list[eventId] = dateLocale(now);
    this.writePurgeList(list);
  }

  // Effacer les événements quittés un jour précédent, une fois leurs envois en attente partis
  async purgeOldEvents(now = Date.now()): Promise<string[]> {
    const enAttente = new Set<string>();
    for (const m of this.outbox as any[]) {
      const id = m?.data?.eventId ?? m?.message?.eventId;
      if (typeof id === 'string') enAttente.add(id);
      if (Array.isArray(m?.items)) {
        for (const it of m.items) {
          if (typeof it?.eventId === 'string') enAttente.add(it.eventId);
        }
      }
    }
    const { effacer, garder } = evenementsAEffacer(this.readPurgeList(), dateLocale(now), this.readTabletEvent(), enAttente);
    for (const eventId of effacer) {
      await db.transaction('rw', [db.events, db.tickets, db.technicians, db.participants, db.attendees], async () => {
        await db.tickets.where('eventId').equals(eventId).delete();
        await db.technicians.where('eventId').equals(eventId).delete();
        await db.participants.where('eventId').equals(eventId).delete();
        await db.attendees.where('eventId').equals(eventId).delete();
        await db.events.delete(eventId);
      });
    }
    this.writePurgeList(garder);
    if (effacer.length > 0) notifySync();
    return effacer;
  }

  private startPurgeTimer() {
    if (this.purgeTimer) return;
    void this.purgeOldEvents().catch(() => {});
    this.purgeTimer = setInterval(() => void this.purgeOldEvents().catch(() => {}), PURGE_INTERVAL_MS);
  }

}

export const networkManager = new P2PNetworkManager();

// Sur tablette, toute demande iFixit ou Kiwix (.zim) passe par le PC hôte
if (getDeviceRole() === 'tablette') {
  setIfixitRelay(networkManager.ifixitRelay());
  setZimRelay(networkManager.zimRelay());
}
