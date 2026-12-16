import { db } from '../db';
import type {
  EventSettings,
  PublicMediaItem,
  PublicMediaMeta,
  PublicMediaShowcaseConfig,
  PublicMediaSlotId,
  PublicShowcaseSlideId
} from '../types';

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
    updatedAt: item.updatedAt
  };
}

export async function getAllPublicMediaMeta(): Promise<Record<PublicMediaSlotId, PublicMediaMeta | null>> {
  const items = await getAllPublicMediaItems();
  return {
    'video-1': items['video-1'] ? stripBlob(items['video-1']) : null,
    'video-2': items['video-2'] ? stripBlob(items['video-2']) : null
  };
}

/**
 * Enregistre une vidéo locale (MP4 4K/HD, WebM, QuickTime jusqu'à 3 Go) dans IndexedDB sur le poste hôte.
 */
export async function savePublicMediaVideo(
  id: PublicMediaSlotId,
  file: File
): Promise<PublicMediaMeta> {
  const looksLikeVideo = file.type.startsWith('video/') || VIDEO_EXTENSION_RE.test(file.name);
  if (!looksLikeVideo) {
    throw new Error('Veuillez sélectionner un fichier vidéo (MP4, MOV ou WebM).');
  }
  if (file.size > MAX_PUBLIC_VIDEO_BYTES) {
    throw new Error('La vidéo dépasse la limite locale de 3 Go.');
  }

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
