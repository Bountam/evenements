import { networkManager } from '../network';
import { getCompanionEndpoint } from '../utils/sqliteBackup';
import type {
  DeviceCategory,
  EventSettings,
  RepairBarrier,
  RepairTicket,
  RestartersHistoricalStats,
  RestartersUpcomingEvent,
  TicketStatus
} from '../types';

export const RESTARTERS_BASE_URL = 'https://restarters.net';
export const DEFAULT_RESTARTERS_GROUP_ID = 29;
export const RESTARTERS_TIMEOUT_MS = 10_000;

export const RESTARTERS_API_TOKEN_STORAGE_KEY = 'insertech_restarters_api_token';
export const RESTARTERS_GROUP_ID_STORAGE_KEY = 'insertech_restarters_group_id';
export const RESTARTERS_HISTORY_CACHE_KEY = 'insertech_restarters_history_cache';
export const RESTARTERS_EVENT_STATS_CACHE_KEY = 'insertech_restarters_event_stats_cache';
const RESTARTERS_CHANNEL_NAME = 'insertech_restarters_channel';

const historyChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(RESTARTERS_CHANNEL_NAME)
    : null;
const localHistoryListeners = new Set<(stats: RestartersHistoricalStats | null) => void>();

export type RestartersStatus = 'Fixed' | 'Repairable' | 'End of life';
export type RestartersNextSteps = 'More time needed' | 'Professional help' | 'Do it yourself';
export type RestartersSpareParts = 'No' | 'Manufacturer' | 'Third party';

export interface FixometerCategoryMapping {
  id: number;
  label: string;
  itemType: string;
}

export interface SanitizeResult {
  cleaned: string;
  hadRedactions: boolean;
  suspiciousFreeText: boolean;
}

export interface PreparedRestartersDevice {
  ticketId: string;
  include: boolean;
  existingDeviceId: number | null;
  syncedAt: number | null;
  category: number;
  categoryLabel: string;
  itemType: string;
  brand: string;
  model: string;
  ageYears: number | null;
  weightKg: number;
  problem: string;
  notes: string;
  repairStatus: RestartersStatus;
  nextSteps: RestartersNextSteps | '';
  spareParts: RestartersSpareParts | '';
  barrier: RepairBarrier | '';
  hadRedactions: boolean;
  suspiciousFreeText: boolean;
  sourceTicket: RepairTicket;
}

export interface RestartersPublishResultItem {
  ticketId: string;
  itemType: string;
  action: 'create' | 'update' | 'skip';
  ok: boolean;
  deviceId?: number | null;
  error?: string;
}

export interface RestartersPublishSummary {
  ok: boolean;
  mode: 'dry_run' | 'live';
  restartersEventId: number | null;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  warnings: string[];
  payloadPreview: {
    event: Record<string, string | number> | null;
    devices: Record<string, string | number>[];
  };
  results: RestartersPublishResultItem[];
}

export function getRestartersApiToken(): string {
  try {
    return (localStorage.getItem(RESTARTERS_API_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setRestartersApiToken(token: string): void {
  try {
    const cleaned = token.trim();
    if (!cleaned) localStorage.removeItem(RESTARTERS_API_TOKEN_STORAGE_KEY);
    else localStorage.setItem(RESTARTERS_API_TOKEN_STORAGE_KEY, cleaned);
  } catch {
    // Stockage local indisponible
  }
}

export function hasRestartersApiToken(): boolean {
  return Boolean(getRestartersApiToken());
}

export function getRestartersGroupId(): number {
  try {
    const raw = localStorage.getItem(RESTARTERS_GROUP_ID_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RESTARTERS_GROUP_ID;
  } catch {
    return DEFAULT_RESTARTERS_GROUP_ID;
  }
}

export function setRestartersGroupId(groupId: number): void {
  try {
    if (!Number.isFinite(groupId) || groupId <= 0) {
      localStorage.setItem(RESTARTERS_GROUP_ID_STORAGE_KEY, String(DEFAULT_RESTARTERS_GROUP_ID));
      return;
    }
    localStorage.setItem(RESTARTERS_GROUP_ID_STORAGE_KEY, String(Math.round(groupId)));
  } catch {
    // Stockage local indisponible
  }
}

export function getCachedRestartersHistory(): RestartersHistoricalStats | null {
  try {
    const raw = localStorage.getItem(RESTARTERS_HISTORY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RestartersHistoricalStats;
    if (!parsed || typeof parsed.groupId !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedRestartersHistory(stats: RestartersHistoricalStats): void {
  try {
    localStorage.setItem(RESTARTERS_HISTORY_CACHE_KEY, JSON.stringify(stats));
  } catch {
    // Quota ou stockage indisponible
  }
  localHistoryListeners.forEach((cb) => {
    try {
      cb(stats);
    } catch {
      // Ignore callback error
    }
  });
  if (historyChannel) {
    try {
      historyChannel.postMessage({ type: 'HISTORY_UPDATED', stats });
    } catch {
      // Ignore BroadcastChannel error
    }
  }
}

export function onRestartersHistoryChange(
  cb: (stats: RestartersHistoricalStats | null) => void
): () => void {
  localHistoryListeners.add(cb);

  const channelHandler = (ev: MessageEvent) => {
    if (ev.data?.type === 'HISTORY_UPDATED') {
      cb(ev.data.stats || getCachedRestartersHistory());
    }
  };
  const storageHandler = (ev: StorageEvent) => {
    if (ev.key === RESTARTERS_HISTORY_CACHE_KEY) {
      cb(getCachedRestartersHistory());
    }
  };

  if (historyChannel) historyChannel.addEventListener('message', channelHandler);
  if (typeof window !== 'undefined') window.addEventListener('storage', storageHandler);

  return () => {
    localHistoryListeners.delete(cb);
    if (historyChannel) historyChannel.removeEventListener('message', channelHandler);
    if (typeof window !== 'undefined') window.removeEventListener('storage', storageHandler);
  };
}

async function fetchRestartersJson<T = any>(path: string, timeoutMs = RESTARTERS_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${RESTARTERS_BASE_URL}${path}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${path})`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface RestartersGroupInfo {
  id: number;
  name: string;
  location: string;
  area: string;
  website: string;
  hosts: number;
  restarters: number;
  updatedAt: string;
}

export async function fetchRestartersGroupInfo(
  groupId = getRestartersGroupId()
): Promise<RestartersGroupInfo> {
  const payload = await fetchRestartersJson<{ data: any }>(`/api/v2/groups/${groupId}`);
  const d = payload?.data;
  if (!d || typeof d.id !== 'number') {
    throw new Error(`Groupe Restarters #${groupId} introuvable.`);
  }
  return {
    id: d.id,
    name: String(d.name || `Groupe #${groupId}`),
    location: String(d.location?.location || ''),
    area: String(d.location?.area || ''),
    website: String(d.website || ''),
    hosts: Number(d.hosts || 0),
    restarters: Number(d.restarters || 0),
    updatedAt: String(d.updated_at || '')
  };
}

export async function fetchRestartersGroupEvents(
  groupId = getRestartersGroupId()
): Promise<RestartersUpcomingEvent[]> {
  const payload = await fetchRestartersJson<{ data: any[] }>(`/api/v2/groups/${groupId}/events`);
  const list = Array.isArray(payload?.data) ? payload.data : [];
  return list
    .map((ev) => ({
      id: Number(ev.id),
      title: String(ev.title || 'Réparothon'),
      start: String(ev.start || ''),
      end: String(ev.end || ''),
      location: String(ev.location || ev.group?.location?.location || 'Montréal, QC'),
      timezone: ev.timezone ? String(ev.timezone) : 'America/Toronto',
      lat: typeof ev.lat === 'number' ? ev.lat : undefined,
      lng: typeof ev.lng === 'number' ? ev.lng : undefined,
      updatedAt: ev.updated_at ? String(ev.updated_at) : ''
    }))
    .filter((ev) => Number.isFinite(ev.id) && ev.start)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}

export function splitUpcomingAndRecentEvents(
  events: RestartersUpcomingEvent[],
  referenceTimeMs = Date.now()
): { upcoming: RestartersUpcomingEvent[]; recent: RestartersUpcomingEvent[] } {
  const dayStartMs = referenceTimeMs - 12 * 60 * 60 * 1000;
  const upcoming: RestartersUpcomingEvent[] = [];
  const recent: RestartersUpcomingEvent[] = [];
  for (const ev of events) {
    const t = Date.parse(ev.start);
    if (Number.isFinite(t) && t >= dayStartMs) upcoming.push(ev);
    else recent.push(ev);
  }
  upcoming.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return { upcoming, recent };
}

interface CachedEventStatsEntry {
  updatedAt: string;
  stats: Record<string, number>;
}

function readEventStatsCache(): Record<string, CachedEventStatsEntry> {
  try {
    const raw = localStorage.getItem(RESTARTERS_EVENT_STATS_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function writeEventStatsCache(cache: Record<string, CachedEventStatsEntry>): void {
  try {
    localStorage.setItem(RESTARTERS_EVENT_STATS_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Stockage plein
  }
}

export async function syncRestartersHistoricalStats(
  groupId = getRestartersGroupId(),
  onProgress?: (done: number, total: number) => void
): Promise<RestartersHistoricalStats> {
  const [groupInfo, eventsPayload] = await Promise.all([
    fetchRestartersGroupInfo(groupId),
    fetchRestartersJson<{ data: any[] }>(`/api/v2/groups/${groupId}/events`)
  ]);

  const rawEvents = Array.isArray(eventsPayload?.data) ? eventsPayload.data : [];
  const statsCache = readEventStatsCache();
  const total = rawEvents.length;
  let done = 0;
  onProgress?.(0, total);

  const toFetch: any[] = [];
  const collectedStats: Record<string, number>[] = [];

  for (const ev of rawEvents) {
    const key = String(ev.id);
    const updatedAt = String(ev.updated_at || '');
    const cached = statsCache[key];
    if (cached && updatedAt && cached.updatedAt === updatedAt && cached.stats) {
      collectedStats.push(cached.stats);
      done++;
    } else {
      toFetch.push(ev);
    }
  }
  onProgress?.(done, total);

  const BATCH_SIZE = 5;
  for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
    const batch = toFetch.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (ev) => {
        try {
          const detail = await fetchRestartersJson<{ data: any }>(`/api/v2/events/${ev.id}`, 10_000);
          const s = detail?.data?.stats;
          if (s && typeof s === 'object') {
            const normalized: Record<string, number> = {
              fixed_devices: Number(s.fixed_devices || 0),
              repairable_devices: Number(s.repairable_devices || 0),
              dead_devices: Number(s.dead_devices || 0),
              co2_total: Number(s.co2_total || 0),
              waste_total: Number(s.waste_total || 0),
              participants: Number(s.participants || 0),
              hours_volunteered: Number(s.hours_volunteered || 0),
              devices_powered: Number(s.devices_powered || 0),
              devices_unpowered: Number(s.devices_unpowered || 0)
            };
            collectedStats.push(normalized);
            statsCache[String(ev.id)] = {
              updatedAt: String(ev.updated_at || ''),
              stats: normalized
            };
          }
        } catch {
          // Tolérant aux erreurs individuelles
        } finally {
          done++;
          onProgress?.(done, total);
        }
      })
    );
  }

  writeEventStatsCache(statsCache);

  let activeEvents = 0;
  let fixedDevices = 0;
  let repairableDevices = 0;
  let deadDevices = 0;
  let co2TotalKg = 0;
  let wasteTotalKg = 0;
  let participants = 0;
  let hoursVolunteered = 0;

  for (const s of collectedStats) {
    const hasDevices =
      s.fixed_devices + s.repairable_devices + s.dead_devices + s.devices_powered + s.devices_unpowered > 0;
    if (hasDevices) activeEvents++;
    fixedDevices += s.fixed_devices || 0;
    repairableDevices += s.repairable_devices || 0;
    deadDevices += s.dead_devices || 0;
    co2TotalKg += s.co2_total || 0;
    wasteTotalKg += s.waste_total || 0;
    participants += s.participants || 0;
    hoursVolunteered += s.hours_volunteered || 0;
  }

  const summary: RestartersHistoricalStats = {
    groupId,
    groupName: groupInfo.name,
    fetchedAt: Date.now(),
    totalEvents: rawEvents.length,
    activeEvents,
    fixedDevices,
    repairableDevices,
    deadDevices,
    co2TotalKg: Math.round(co2TotalKg),
    wasteTotalKg: Number(wasteTotalKg.toFixed(1)),
    participants,
    hoursVolunteered: Math.round(hoursVolunteered)
  };

  saveCachedRestartersHistory(summary);
  return summary;
}

export function mapCategoryToFixometer(category: DeviceCategory): FixometerCategoryMapping {
  switch (category) {
    case 'pc_tour':
      return { id: 11, label: 'Desktop computer', itemType: 'Ordinateur de bureau' };
    case 'laptop':
      return { id: 16, label: 'Laptop medium', itemType: 'Ordinateur portable' };
    case 'cellulaire':
      return { id: 25, label: 'Mobile', itemType: 'Téléphone cellulaire' };
    case 'tablette':
      return { id: 26, label: 'Tablet', itemType: 'Tablette' };
    default:
      return { id: 46, label: 'Misc', itemType: 'Appareil électronique' };
  }
}

export const FIXOMETER_CATEGORY_OPTIONS: FixometerCategoryMapping[] = [
  { id: 16, label: 'Laptop medium', itemType: 'Ordinateur portable' },
  { id: 15, label: 'Laptop large', itemType: 'Ordinateur portable (grand)' },
  { id: 17, label: 'Laptop small', itemType: 'Ordinateur portable (compact)' },
  { id: 11, label: 'Desktop computer', itemType: 'Ordinateur de bureau' },
  { id: 25, label: 'Mobile', itemType: 'Téléphone cellulaire' },
  { id: 26, label: 'Tablet', itemType: 'Tablette' },
  { id: 14, label: 'Flat screen 22-24"', itemType: 'Écran plat' },
  { id: 19, label: 'PC accessory', itemType: 'Accessoire informatique' },
  { id: 20, label: 'Printer/scanner', itemType: 'Imprimante / numériseur' },
  { id: 46, label: 'Misc', itemType: 'Appareil électronique' }
];

export function mapStatusToRestarters(
  status: TicketStatus,
  eventType?: EventSettings['type']
): RestartersStatus | null {
  if (status === 'repare') return 'Fixed';
  if (status === 'semi_repare') {
    return eventType === 'install_fest_linux' ? 'Fixed' : 'Repairable';
  }
  if (status === 'non_reparable') return 'End of life';
  return null;
}

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeTextForRestarters(text: string, ticket: RepairTicket): SanitizeResult {
  let current = String(text || '').trim();
  if (!current) {
    return { cleaned: '', hadRedactions: false, suspiciousFreeText: false };
  }

  let hadRedactions = false;
  const redact = (pattern: RegExp) => {
    const next = current.replace(pattern, () => {
      hadRedactions = true;
      return '[masqué]';
    });
    current = next;
  };

  // Courriels
  redact(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi);
  // Codes postaux canadiens (ex. H1Y 3J8 / H1Y3J8)
  redact(/\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi);
  // Numéros de téléphone nord-américains et internationaux
  redact(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g);

  // Tokens du nom du visiteur (≥ 3 caractères)
  const rawNames = [
    ticket.visitorName,
    ticket.extraData?.contact?.firstName,
    ticket.extraData?.contact?.lastName
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');

  const tokens = Array.from(
    new Set(
      rawNames
        .split(/[\s,'’"-]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3)
    )
  );

  for (const tok of tokens) {
    const tokNoAccent = stripAccents(tok);
    const patterns = Array.from(new Set([tok, tokNoAccent]));
    for (const pat of patterns) {
      const rx = new RegExp(`\\b${escapeRegExp(pat)}\\b`, 'gi');
      redact(rx);
    }
    // Vérification sans accents sur le texte complet
    if (stripAccents(current).toLowerCase().includes(tokNoAccent.toLowerCase())) {
      const idx = stripAccents(current).toLowerCase().indexOf(tokNoAccent.toLowerCase());
      if (idx >= 0) {
        current =
          current.slice(0, idx) + '[masqué]' + current.slice(idx + tokNoAccent.length);
        hadRedactions = true;
      }
    }
  }

  // Détection de suspicion résiduelle (symbole @ ou mention téléphone/courriel)
  const suspiciousFreeText =
    hadRedactions ||
    /@/.test(current) ||
    /\b(?:tel|tél|courriel|email|adresse|rue|avenue|blvd)\b/i.test(current);

  return {
    cleaned: current.replace(/\s{2,}/g, ' ').trim(),
    hadRedactions,
    suspiciousFreeText
  };
}

function buildStructuredProblemText(event: EventSettings, ticket: RepairTicket): string {
  const symptoms = Array.isArray(ticket.extraData?.symptoms)
    ? ticket.extraData.symptoms.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  if (symptoms.length > 0) return symptoms.join(' · ');
  if (event.type === 'install_fest_linux') {
    return 'Migration Linux / prolongation de vie logicielle';
  }
  return 'Diagnostic atelier Réparothon';
}

function buildStructuredNotesText(ticket: RepairTicket): string {
  const parts: string[] = [];
  if (Array.isArray(ticket.extraData?.actionsPerformed) && ticket.extraData.actionsPerformed.length > 0) {
    parts.push(`Actions : ${ticket.extraData.actionsPerformed.join(', ')}`);
  }
  if (ticket.extraData?.followUpType === 'piece_rechange' && ticket.extraData?.followUpPart) {
    parts.push(`Pièce recommandée : ${ticket.extraData.followUpPart}`);
  }
  return parts.join(' | ');
}

export function buildPreparedRestartersItems(
  event: EventSettings,
  tickets: RepairTicket[],
  structuredOnly: boolean
): PreparedRestartersDevice[] {
  const items: PreparedRestartersDevice[] = [];
  for (const t of tickets) {
    const restartersStatus = mapStatusToRestarters(t.status, event.type);
    if (!restartersStatus) continue;

    const cat = mapCategoryToFixometer(t.objectCategory);
    const structuredProblem = buildStructuredProblemText(event, t);
    const rawProblem =
      structuredOnly || !t.initialDiagnosis?.trim() ? structuredProblem : t.initialDiagnosis.trim();
    const probSanitized = sanitizeTextForRestarters(rawProblem, t);

    const structuredNotes = buildStructuredNotesText(t);
    const rawNotes = structuredOnly
      ? structuredNotes
      : [structuredNotes, t.resultRemarks?.trim() || ''].filter(Boolean).join(' | ');
    const notesSanitized = sanitizeTextForRestarters(rawNotes, t);

    let nextSteps: RestartersNextSteps | '' = '';
    let spareParts: RestartersSpareParts | '' = '';
    if (restartersStatus === 'Repairable') {
      if (t.extraData?.followUpType === 'piece_rechange') {
        nextSteps = 'Do it yourself';
        spareParts = 'Third party';
      } else if (t.extraData?.followUpType === 'boutique_insertech') {
        nextSteps = 'Professional help';
        spareParts = 'No';
      } else {
        nextSteps = 'More time needed';
        spareParts = 'No';
      }
    }

    const barrier: RepairBarrier | '' =
      restartersStatus === 'End of life' && t.extraData?.repairBarrier
        ? t.extraData.repairBarrier
        : '';

    items.push({
      ticketId: t.id,
      include: true,
      existingDeviceId:
        typeof t.extraData?.restartersDeviceId === 'number' ? t.extraData.restartersDeviceId : null,
      syncedAt:
        typeof t.extraData?.restartersSyncedAt === 'number' ? t.extraData.restartersSyncedAt : null,
      category: cat.id,
      categoryLabel: cat.label,
      itemType: cat.itemType,
      brand: String(t.extraData?.brand || '').trim(),
      model: String(t.extraData?.model || t.objectName || '').trim(),
      ageYears:
        typeof t.extraData?.deviceAgeYears === 'number' ? t.extraData.deviceAgeYears : null,
      weightKg: Number(t.weightKg || 0),
      problem: probSanitized.cleaned || structuredProblem,
      notes: notesSanitized.cleaned,
      repairStatus: restartersStatus,
      nextSteps,
      spareParts,
      barrier,
      hadRedactions: probSanitized.hadRedactions || notesSanitized.hadRedactions,
      suspiciousFreeText: probSanitized.suspiciousFreeText || notesSanitized.suspiciousFreeText,
      sourceTicket: t
    });
  }
  return items;
}

export function isRestartersWriteRelayAvailable(): boolean {
  return getCompanionEndpoint() !== null;
}

export async function callRestartersViaCompanion(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  formFields?: Record<string, string | number>
): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Relais PC indisponible : lancez l'application depuis le lanceur PC (.exe) pour écrire sur Restarters.net."
    };
  }
  const apiToken = getRestartersApiToken();
  if (!apiToken && method !== 'GET') {
    return {
      ok: false,
      status: 401,
      data: null,
      error: 'Aucun jeton API Restarters.net enregistré sur ce PC.'
    };
  }

  const stringFields: Record<string, string> = {};
  if (formFields) {
    for (const [k, v] of Object.entries(formFields)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        stringFields[k] = String(v);
      }
    }
  }

  const res = await fetch(`${endpoint.base}/restarters/proxy?cle=${encodeURIComponent(endpoint.key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      method,
      path,
      apiToken,
      formFields: stringFields
    })
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { message: text };
  }

  if (!res.ok || parsed?.ok === false) {
    return {
      ok: false,
      status: parsed?.status || res.status,
      data: parsed,
      error: parsed?.error || parsed?.message || `Erreur HTTP ${res.status}`
    };
  }

  return {
    ok: true,
    status: parsed?.status || res.status,
    data: parsed?.data ?? parsed
  };
}

export async function testRestartersConnection(
  groupId = getRestartersGroupId()
): Promise<{ ok: boolean; readOk: boolean; writeReady: boolean; message: string }> {
  try {
    const group = await fetchRestartersGroupInfo(groupId);
    const hasToken = hasRestartersApiToken();
    const relayOk = isRestartersWriteRelayAvailable();
    if (!hasToken) {
      return {
        ok: true,
        readOk: true,
        writeReady: false,
        message: `Lecture publique OK (« ${group.name} »). Jeton API non renseigné : import, historique et simulation actifs.`
      };
    }
    if (!relayOk) {
      return {
        ok: true,
        readOk: true,
        writeReady: false,
        message: `Lecture OK (« ${group.name} ») et jeton enregistré. Ouvrez l'app via le lanceur PC (.exe) pour activer l'envoi.`
      };
    }
    const probe = await callRestartersViaCompanion('GET', `/api/v2/groups/${groupId}`);
    if (!probe.ok) {
      return {
        ok: false,
        readOk: true,
        writeReady: false,
        message: `Lecture OK mais le relais a retourné : ${probe.error || `HTTP ${probe.status}`}`
      };
    }
    return {
      ok: true,
      readOk: true,
      writeReady: true,
      message: `Connexion complète prête pour « ${group.name} » (lecture + relais PC + jeton).`
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur réseau';
    return {
      ok: false,
      readOk: false,
      writeReady: false,
      message: `Restarters.net injoignable : ${msg}`
    };
  }
}

function buildEventDates(event: EventSettings, startOverride?: string, endOverride?: string) {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(event.date)
    ? event.date
    : new Date().toISOString().slice(0, 10);
  const start = startOverride || `${isoDate}T13:00:00-05:00`;
  const end = endOverride || `${isoDate}T16:00:00-05:00`;
  return { start, end };
}

function extractCreatedId(payload: any): number | null {
  const candidates = [payload?.data?.id, payload?.id, payload?.event?.id, payload?.device?.id];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export async function publishEventToRestarters(
  event: EventSettings,
  items: PreparedRestartersDevice[],
  options: {
    mode: 'dry_run' | 'live';
    targetRestartersEventId?: number | null;
    groupId?: number;
    eventStartIso?: string;
    eventEndIso?: string;
  }
): Promise<RestartersPublishSummary> {
  const groupId = options.groupId ?? getRestartersGroupId();
  const warnings: string[] = [];
  const { start, end } = buildEventDates(event, options.eventStartIso, options.eventEndIso);

  let targetEventId =
    typeof options.targetRestartersEventId === 'number' && options.targetRestartersEventId > 0
      ? options.targetRestartersEventId
      : null;

  const eventPayload: Record<string, string | number> | null = targetEventId
    ? null
    : {
        groupid: groupId,
        title: event.name.trim() || 'Réparothon Insertech',
        description: `Événement géré hors-ligne via Insertech Événements (${event.type === 'install_fest_linux' ? 'Install Fest Linux' : 'Réparothon'}).`,
        location: event.place ? `${event.place}, ${event.location}` : event.location || 'Montréal, QC',
        start,
        end,
        timezone: 'America/Toronto',
        lat: '45.5417061',
        lng: '-73.5697152'
      };

  const included = items.filter((i) => i.include);
  const skippedCount = items.length - included.length;

  const devicePayloads: { item: PreparedRestartersDevice; fields: Record<string, string | number> }[] = [];
  for (const item of included) {
    if (!item.category || !item.itemType.trim() || !item.repairStatus) {
      warnings.push(`Ticket ${item.ticketId} : catégorie, type ou statut manquant.`);
    }
    if (item.suspiciousFreeText) {
      warnings.push(`Appareil « ${item.model || item.itemType} » : vérifiez le texte libre (indice Loi 25).`);
    }
    const fields: Record<string, string | number> = {
      ...(targetEventId ? { eventid: targetEventId } : {}),
      category: item.category,
      item_type: item.itemType.trim(),
      repair_status: item.repairStatus,
      problem: item.problem.trim() || 'Diagnostic atelier'
    };
    if (item.brand.trim()) fields.brand = item.brand.trim();
    if (item.model.trim()) fields.model = item.model.trim();
    if (item.ageYears !== null && item.ageYears > 0) fields.age = item.ageYears;
    if (item.weightKg > 0) fields.estimate = Number(item.weightKg.toFixed(2));
    if (item.notes.trim()) fields.notes = item.notes.trim();
    if (item.repairStatus === 'Repairable') {
      if (item.nextSteps) fields.next_steps = item.nextSteps;
      if (item.spareParts) fields.spare_parts = item.spareParts;
    }
    if (item.repairStatus === 'End of life' && item.barrier) {
      fields.barrier = item.barrier;
    }
    devicePayloads.push({ item, fields });
  }

  if (options.mode === 'dry_run') {
    const results: RestartersPublishResultItem[] = items.map((item) => {
      if (!item.include) {
        return { ticketId: item.ticketId, itemType: item.itemType, action: 'skip', ok: true };
      }
      return {
        ticketId: item.ticketId,
        itemType: item.itemType,
        action: item.existingDeviceId ? 'update' : 'create',
        ok: Boolean(item.category && item.itemType.trim() && item.repairStatus),
        deviceId: item.existingDeviceId
      };
    });
    return {
      ok: true,
      mode: 'dry_run',
      restartersEventId: targetEventId,
      createdCount: included.filter((i) => !i.existingDeviceId).length,
      updatedCount: included.filter((i) => Boolean(i.existingDeviceId)).length,
      skippedCount,
      errorCount: 0,
      warnings,
      payloadPreview: {
        event: eventPayload,
        devices: devicePayloads.map((d) => d.fields)
      },
      results
    };
  }

  // Mode LIVE via le relais compagnon PC
  if (!targetEventId && eventPayload) {
    const evResp = await callRestartersViaCompanion('POST', '/api/v2/events', eventPayload);
    if (!evResp.ok) {
      return {
        ok: false,
        mode: 'live',
        restartersEventId: null,
        createdCount: 0,
        updatedCount: 0,
        skippedCount,
        errorCount: included.length,
        warnings: [...warnings, evResp.error || 'Échec de création de l’événement sur Restarters.net'],
        payloadPreview: { event: eventPayload, devices: devicePayloads.map((d) => d.fields) },
        results: []
      };
    }
    targetEventId = extractCreatedId(evResp.data);
    if (targetEventId) {
      await networkManager.writeToDatabase('events', 'put', {
        ...event,
        extraData: {
          ...(event.extraData || {}),
          restartersEventId: targetEventId,
          restartersGroupId: groupId,
          restartersSyncedAt: Date.now()
        }
      });
    }
  }

  const results: RestartersPublishResultItem[] = [];
  let createdCount = 0;
  let updatedCount = 0;
  let errorCount = 0;

  for (const entry of items) {
    if (!entry.include) {
      results.push({ ticketId: entry.ticketId, itemType: entry.itemType, action: 'skip', ok: true });
      continue;
    }
    const payloadObj = devicePayloads.find((d) => d.item.ticketId === entry.ticketId)!;
    const fields = {
      ...payloadObj.fields,
      ...(targetEventId ? { eventid: targetEventId } : {})
    };
    const isUpdate = Boolean(entry.existingDeviceId);
    const resp = isUpdate
      ? await callRestartersViaCompanion('PATCH', `/api/v2/devices/${entry.existingDeviceId}`, fields)
      : await callRestartersViaCompanion('POST', '/api/v2/devices', fields);

    if (resp.ok) {
      const deviceId = isUpdate ? entry.existingDeviceId : extractCreatedId(resp.data);
      const now = Date.now();
      await networkManager.writeToDatabase('tickets', 'put', {
        ...entry.sourceTicket,
        extraData: {
          ...(entry.sourceTicket.extraData || {}),
          restartersDeviceId: deviceId ?? entry.existingDeviceId ?? null,
          restartersSyncedAt: now
        }
      });
      if (isUpdate) updatedCount++;
      else createdCount++;
      results.push({
        ticketId: entry.ticketId,
        itemType: entry.itemType,
        action: isUpdate ? 'update' : 'create',
        ok: true,
        deviceId
      });
    } else {
      errorCount++;
      results.push({
        ticketId: entry.ticketId,
        itemType: entry.itemType,
        action: isUpdate ? 'update' : 'create',
        ok: false,
        error: resp.error || `HTTP ${resp.status}`
      });
    }
  }

  return {
    ok: errorCount === 0,
    mode: 'live',
    restartersEventId: targetEventId,
    createdCount,
    updatedCount,
    skippedCount,
    errorCount,
    warnings,
    payloadPreview: {
      event: eventPayload,
      devices: devicePayloads.map((d) => d.fields)
    },
    results
  };
}
