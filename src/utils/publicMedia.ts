import { db } from '../db';
import { getCompanionEndpoint } from './sqliteBackup';
import type {
  EventSettings,
  PublicMediaItem,
  PublicMediaMeta,
  PublicMediaShowcaseConfig,
  PublicMediaSlotId,
  PublicShowcaseSlideId
} from '../types';

export interface PublicMediaUploadProgress {
  phase: 'uploading' | 'converting' | 'saving';
  percent: number;
  label: string;
}

export interface ResolvedPublicMediaSource {
  meta: PublicMediaMeta;
  streamUrl?: string;
  blob?: Blob;
}

const COMPANION_CHUNK_BYTES = 8 * 1024 * 1024; // 8 Mo par morceau HTTP
const COMPANION_STATUS_POLL_MS = 500;
const COMPANION_MAX_CONVERT_POLLS = 7200; // 1 heure max pour les très longues vidéos 4K

const PUBLIC_MEDIA_CHANNEL_NAME = 'insertech_public_media_channel';
const mediaChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(PUBLIC_MEDIA_CHANNEL_NAME)
    : null;
const localMediaListeners = new Set<() => void>();

export const MAX_PUBLIC_VIDEO_BYTES = 3 * 1024 * 1024 * 1024; // 3 Go
const VIDEO_EXTENSION_RE = /\.(mp4|m4v|webm|mov|ogv)$/i;

function inferVideoMimeType(file: File): string {
  if (file.type && file.type.startsWith('video/')) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.ogv')) return 'video/ogg';
  return 'video/mp4';
}

export const DEFAULT_PUBLIC_SLIDE_ORDER: PublicShowcaseSlideId[] = [
  'prizes',
  'video-1',
  'capsule_economie_sociale',
  'capsule_economie_circulaire',
  'video-2',
  'capsule_insertion',
  'capsule_techno_engage'
];

/**
 * Normalise l'ordre des diapositives de l'Écran Public tout en garantissant l'unicité et la complétude.
 */
export function normalizePublicSlideOrder(order?: unknown): PublicShowcaseSlideId[] {
  const validSet = new Set<PublicShowcaseSlideId>(DEFAULT_PUBLIC_SLIDE_ORDER);
  const seen = new Set<PublicShowcaseSlideId>();
  const result: PublicShowcaseSlideId[] = [];

  if (Array.isArray(order)) {
    for (const entry of order) {
      if (typeof entry === 'string' && validSet.has(entry as PublicShowcaseSlideId)) {
        const id = entry as PublicShowcaseSlideId;
        if (!seen.has(id)) {
          seen.add(id);
          result.push(id);
        }
      }
    }
  }

  for (const fallbackId of DEFAULT_PUBLIC_SLIDE_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      result.push(fallbackId);
    }
  }

  return result;
}

export const DEFAULT_PUBLIC_MEDIA_CONFIG: PublicMediaShowcaseConfig = {
  enabled: true,
  slideDurationSec: 12,
  slideOrder: DEFAULT_PUBLIC_SLIDE_ORDER,
  showPrizes: true,
  videoMuted: false
};

/**
 * Lit la configuration de vitrine média d'un événement avec repli sûr sur les valeurs par défaut.
 */
export function resolvePublicMediaConfig(event?: EventSettings | null): PublicMediaShowcaseConfig {
  const raw = event?.extraData?.publicMediaConfig;
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PUBLIC_MEDIA_CONFIG, slideOrder: [...DEFAULT_PUBLIC_SLIDE_ORDER] };
  }
  const duration = raw.slideDurationSec;
  const validDuration: 8 | 12 | 16 = duration === 8 || duration === 16 ? duration : 12;
  return {
    enabled: true,
    slideDurationSec: validDuration,
    slideOrder: normalizePublicSlideOrder(raw.slideOrder),
    showPrizes: typeof raw.showPrizes === 'boolean' ? raw.showPrizes : true,
    videoMuted: typeof raw.videoMuted === 'boolean' ? raw.videoMuted : false,
    capsules: raw.capsules && typeof raw.capsules === 'object' ? raw.capsules : undefined,
    showAwareness: typeof raw.showAwareness === 'boolean' ? raw.showAwareness : undefined
  };
}

function notifyPublicMediaChange(): void {
  localMediaListeners.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.error('Erreur listener média public:', e);
    }
  });
  if (mediaChannel) {
    mediaChannel.postMessage({ type: 'PUBLIC_MEDIA_UPDATED', timestamp: Date.now() });
  }
}

/**
 * S'abonne aux ajouts ou suppressions de vidéos locales (même onglet + ?vue=public).
 */
export function onPublicMediaChange(cb: () => void): () => void {
  localMediaListeners.add(cb);
  const handleChannel = (event: MessageEvent) => {
    if (event.data && event.data.type === 'PUBLIC_MEDIA_UPDATED') {
      cb();
    }
  };
  if (mediaChannel) {
    mediaChannel.addEventListener('message', handleChannel);
  }
  return () => {
    localMediaListeners.delete(cb);
    if (mediaChannel) {
      mediaChannel.removeEventListener('message', handleChannel);
    }
  };
}

export async function getPublicMediaSlot(id: PublicMediaSlotId): Promise<PublicMediaItem | undefined> {
  return db.publicMedia.get(id);
}

export async function getAllPublicMediaItems(): Promise<Record<PublicMediaSlotId, PublicMediaItem | null>> {
  const all = await db.publicMedia.toArray();
  const map: Record<PublicMediaSlotId, PublicMediaItem | null> = {
    'video-1': null,
    'video-2': null
  };
  for (const item of all) {
    if (item.id === 'video-1' || item.id === 'video-2') {
      map[item.id] = item;
    }
  }
  return map;
}

function stripBlob(item: PublicMediaItem): PublicMediaMeta {
  return {
    id: item.id,
    title: item.title,
    fileName: item.fileName,
    mimeType: item.mimeType,
    size: item.size,
    updatedAt: item.updatedAt,
    storageBackend: 'indexeddb'
  };
}

function buildCompanionStreamUrl(slot: PublicMediaSlotId, updatedAt: number): string | undefined {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return undefined;
  return `${endpoint.base}/public-media/stream?slot=${encodeURIComponent(slot)}&cle=${encodeURIComponent(endpoint.key)}&v=${updatedAt}`;
}

function normalizeCompanionMeta(raw: any): PublicMediaMeta | null {
  if (!raw || (raw.id !== 'video-1' && raw.id !== 'video-2')) return null;
  const updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now();
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : raw.id === 'video-1' ? 'Vidéo 1' : 'Vidéo 2',
    fileName: typeof raw.fileName === 'string' && raw.fileName.trim() ? raw.fileName : `${raw.id}.mp4`,
    mimeType: typeof raw.mimeType === 'string' && raw.mimeType.trim() ? raw.mimeType : 'video/mp4',
    size: typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0,
    updatedAt,
    originalSize: typeof raw.originalSize === 'number' && Number.isFinite(raw.originalSize) ? raw.originalSize : undefined,
    durationSec: typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec) ? raw.durationSec : null,
    optimized: raw.optimized === true,
    storageBackend: 'companion',
    streamUrl: buildCompanionStreamUrl(raw.id, updatedAt)
  };
}

async function fetchCompanionMediaList(): Promise<Record<PublicMediaSlotId, PublicMediaMeta | null> | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  try {
    const res = await fetch(`${endpoint.base}/public-media/list?cle=${encodeURIComponent(endpoint.key)}`, {
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok || !data?.items) return null;
    return {
      'video-1': normalizeCompanionMeta(data.items['video-1']),
      'video-2': normalizeCompanionMeta(data.items['video-2'])
    };
  } catch {
    return null;
  }
}

/**
 * Résout la source vidéo optimale pour chaque emplacement :
 * streaming disque HTTP 206 du compagnon PC si disponible, sinon repli Blob IndexedDB.
 */
export async function getAllPublicMediaSources(): Promise<Record<PublicMediaSlotId, ResolvedPublicMediaSource | null>> {
  const [companionItems, idbItems] = await Promise.all([fetchCompanionMediaList(), getAllPublicMediaItems()]);
  const result: Record<PublicMediaSlotId, ResolvedPublicMediaSource | null> = {
    'video-1': null,
    'video-2': null
  };

  for (const slot of ['video-1', 'video-2'] as PublicMediaSlotId[]) {
    const comp = companionItems?.[slot];
    if (comp && comp.streamUrl) {
      result[slot] = { meta: comp, streamUrl: comp.streamUrl };
      continue;
    }
    const idbItem = idbItems[slot];
    if (idbItem) {
      result[slot] = { meta: stripBlob(idbItem), blob: idbItem.blob };
    }
  }
  return result;
}

export async function getAllPublicMediaMeta(): Promise<Record<PublicMediaSlotId, PublicMediaMeta | null>> {
  const sources = await getAllPublicMediaSources();
  return {
    'video-1': sources['video-1']?.meta ?? null,
    'video-2': sources['video-2']?.meta ?? null
  };
}

async function saveViaCompanion(
  id: PublicMediaSlotId,
  file: File,
  onProgress?: (progress: PublicMediaUploadProgress) => void
): Promise<PublicMediaMeta | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  const cle = encodeURIComponent(endpoint.key);

  let initRes: Response;
  try {
    initRes = await fetch(
      `${endpoint.base}/public-media/upload-init?cle=${cle}&slot=${encodeURIComponent(id)}&fileName=${encodeURIComponent(file.name)}&totalSize=${file.size}`,
      { method: 'POST', cache: 'no-store' }
    );
  } catch {
    return null;
  }

  if (initRes.status === 404) {
    return null;
  }

  const initJson = await initRes.json().catch(() => null);
  if (!initRes.ok || !initJson?.ok || !initJson?.uploadId) {
    throw new Error(initJson?.error || 'Impossible de préparer l’envoi vers le moteur local.');
  }
  const uploadId = String(initJson.uploadId);

  onProgress?.({ phase: 'uploading', percent: 0, label: 'Envoi vers le moteur local… 0 %' });

  for (let offset = 0; offset < file.size; offset += COMPANION_CHUNK_BYTES) {
    const end = Math.min(file.size, offset + COMPANION_CHUNK_BYTES);
    const slice = file.slice(offset, end);
    const chunkRes = await fetch(
      `${endpoint.base}/public-media/upload-chunk?cle=${cle}&slot=${encodeURIComponent(id)}&uploadId=${encodeURIComponent(uploadId)}&offset=${offset}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: slice,
        cache: 'no-store'
      }
    );
    const chunkJson = await chunkRes.json().catch(() => null);
    if (!chunkRes.ok || !chunkJson?.ok) {
      throw new Error(chunkJson?.error || 'Erreur pendant le transfert de la vidéo.');
    }
    const uploadPct = Math.max(1, Math.min(40, Math.round((end / file.size) * 40)));
    onProgress?.({
      phase: 'uploading',
      percent: uploadPct,
      label: `Envoi vers le moteur local… ${Math.round((end / file.size) * 100)} %`
    });
  }

  onProgress?.({ phase: 'converting', percent: 40, label: 'Optimisation 1080p H.264…' });
  const finishRes = await fetch(
    `${endpoint.base}/public-media/upload-finish?cle=${cle}&slot=${encodeURIComponent(id)}&uploadId=${encodeURIComponent(uploadId)}&fileName=${encodeURIComponent(file.name)}`,
    { method: 'POST', cache: 'no-store' }
  );
  const finishJson = await finishRes.json().catch(() => null);
  if (!finishRes.ok || !finishJson?.ok) {
    throw new Error(finishJson?.error || 'Impossible de lancer l’optimisation vidéo.');
  }

  for (let poll = 0; poll < COMPANION_MAX_CONVERT_POLLS; poll++) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, COMPANION_STATUS_POLL_MS));
    const statusRes = await fetch(
      `${endpoint.base}/public-media/status?cle=${cle}&slot=${encodeURIComponent(id)}`,
      { cache: 'no-store' }
    );
    if (!statusRes.ok) continue;
    const statusJson = await statusRes.json().catch(() => null);
    const job = statusJson?.job;
    if (!job) continue;

    if (job.status === 'converting') {
      const convPct = typeof job.progressPct === 'number' ? Math.max(0, Math.min(99, job.progressPct)) : 0;
      const totalPct = Math.min(99, 40 + Math.round(convPct * 0.59));
      onProgress?.({
        phase: 'converting',
        percent: totalPct,
        label: convPct > 0 ? `Optimisation 1080p H.264… ${convPct} %` : 'Optimisation 1080p H.264…'
      });
      continue;
    }

    if (job.status === 'done') {
      const meta = normalizeCompanionMeta(job.meta || statusJson?.meta);
      if (!meta) {
        throw new Error('Métadonnées vidéo optimisée manquantes.');
      }
      await db.publicMedia.delete(id).catch(() => {});
      onProgress?.({ phase: 'converting', percent: 100, label: 'Vidéo prête.' });
      notifyPublicMediaChange();
      return meta;
    }

    if (job.status === 'error') {
      throw new Error(job.error || 'Échec de la conversion vidéo.');
    }
  }

  throw new Error('Délai dépassé pendant l’optimisation vidéo.');
}

/**
 * Enregistre une vidéo locale (jusqu'à 3 Go) :
 * via le compagnon PC + ffmpeg (1080p H.264 +faststart en streaming disque HTTP 206),
 * avec repli IndexedDB dans le navigateur seul / PWA.
 */
export async function savePublicMediaVideo(
  id: PublicMediaSlotId,
  file: File,
  onProgress?: (progress: PublicMediaUploadProgress) => void
): Promise<PublicMediaMeta> {
  const looksLikeVideo = file.type.startsWith('video/') || VIDEO_EXTENSION_RE.test(file.name);
  if (!looksLikeVideo) {
    throw new Error('Veuillez sélectionner un fichier vidéo (MP4, MOV ou WebM).');
  }
  if (file.size > MAX_PUBLIC_VIDEO_BYTES) {
    throw new Error('La vidéo dépasse la limite locale de 3 Go.');
  }

  const companionMeta = await saveViaCompanion(id, file, onProgress);
  if (companionMeta) {
    return companionMeta;
  }

  onProgress?.({ phase: 'saving', percent: 50, label: 'Enregistrement local…' });

  if (typeof navigator !== 'undefined' && navigator.storage) {
    if (typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => {});
    }
    if (typeof navigator.storage.estimate === 'function') {
      try {
        const estimate = await navigator.storage.estimate();
        if (
          typeof estimate.quota === 'number' &&
          typeof estimate.usage === 'number' &&
          estimate.quota > 0 &&
          file.size > Math.max(0, estimate.quota - estimate.usage)
        ) {
          throw new Error(
            `Espace de stockage local insuffisant pour cette vidéo (${formatMediaFileSize(file.size)}). Libérez de l’espace disque ou retirez l’autre vidéo.`
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('Espace de stockage local insuffisant')) {
          throw err;
        }
      }
    }
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || (id === 'video-1' ? 'Vidéo 1' : 'Vidéo 2');
  const item: PublicMediaItem = {
    id,
    title: baseName,
    fileName: file.name,
    mimeType: inferVideoMimeType(file),
    size: file.size,
    blob: file,
    updatedAt: Date.now()
  };

  try {
    await db.publicMedia.put(item);
  } catch (err: unknown) {
    const errName = err instanceof DOMException ? err.name : (err as { name?: string })?.name;
    if (errName === 'QuotaExceededError') {
      throw new Error(
        `Espace de stockage local insuffisant pour enregistrer cette vidéo (${formatMediaFileSize(file.size)}). Libérez de l’espace disque ou retirez l’autre vidéo.`
      );
    }
    throw err;
  }

  notifyPublicMediaChange();
  return stripBlob(item);
}

export interface LocalVideoProbeResult {
  playable: boolean;
  width: number;
  height: number;
  durationSec: number | null;
  warning?: string;
}

/**
 * Vérifie de manière non bloquante si le navigateur local sait décoder les métadonnées
 * du fichier vidéo (ex. détecte un MP4 H.265/HEVC non décodable vs MP4 4K H.264/AV1/VP9).
 */
export async function probeLocalVideoFile(file: File): Promise<LocalVideoProbeResult> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return { playable: true, width: 0, height: 0, durationSec: null };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    let settled = false;
    let timer = 0;

    const cleanup = () => {
      if (timer) window.clearTimeout(timer);
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(objectUrl);
    };

    const finish = (result: LocalVideoProbeResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    timer = window.setTimeout(() => {
      finish({ playable: true, width: 0, height: 0, durationSec: null });
    }, 8_000);

    probe.preload = 'metadata';
    probe.muted = true;
    probe.playsInline = true;

    probe.onloadedmetadata = () => {
      const width = probe.videoWidth || 0;
      const height = probe.videoHeight || 0;
      const durationSec = Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : null;
      if (width === 0 || height === 0) {
        finish({
          playable: false,
          width,
          height,
          durationSec,
          warning:
            'Vidéo enregistrée, mais aucune piste image décodable (souvent MP4 H.265/HEVC). Ré-encodez en MP4 H.264 pour garantir la lecture 4K sur l’Écran Public.'
        });
        return;
      }
      finish({ playable: true, width, height, durationSec });
    };

    probe.onerror = () => {
      finish({
        playable: false,
        width: 0,
        height: 0,
        durationSec: null,
        warning:
          'Vidéo enregistrée, mais ce codec (souvent MP4 H.265/HEVC) risque de ne pas être lisible par ce navigateur. Privilégiez MP4 H.264 pour la 4K.'
      });
    };

    probe.src = objectUrl;
  });
}

export async function deletePublicMediaVideo(id: PublicMediaSlotId): Promise<void> {
  const endpoint = getCompanionEndpoint();
  if (endpoint) {
    try {
      await fetch(
        `${endpoint.base}/public-media/delete?cle=${encodeURIComponent(endpoint.key)}&slot=${encodeURIComponent(id)}`,
        { method: 'POST', cache: 'no-store' }
      );
    } catch {
      // Ignorer si le compagnon n'est plus joignable
    }
  }
  await db.publicMedia.delete(id);
  notifyPublicMediaChange();
}

export function formatMediaFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Mo';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(2).replace('.', ',')} Go`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb < 1) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${kb} Ko`;
  }
  return `${mb.toFixed(1).replace('.', ',')} Mo`;
}

export function formatMediaDuration(durationSec: number | null): string | null {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) return null;
  const totalSec = Math.round(durationSec);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs} s`;
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${secs} s`;
}
