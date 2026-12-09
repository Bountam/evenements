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

export const MAX_PUBLIC_VIDEO_BYTES = 150 * 1024 * 1024; // 150 Mo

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
  showPrizes: true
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
 * Enregistre une vidéo locale (MP4/WebM/QuickTime) dans IndexedDB sur le poste hôte.
 */
export async function savePublicMediaVideo(
  id: PublicMediaSlotId,
  file: File
): Promise<PublicMediaMeta> {
  if (!file.type.startsWith('video/')) {
    throw new Error('Veuillez sélectionner un fichier vidéo (MP4 ou WebM).');
  }
  if (file.size > MAX_PUBLIC_VIDEO_BYTES) {
    throw new Error('La vidéo dépasse la limite locale de 150 Mo.');
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || (id === 'video-1' ? 'Vidéo 1' : 'Vidéo 2');
  const item: PublicMediaItem = {
    id,
    title: baseName,
    fileName: file.name,
    mimeType: file.type || 'video/mp4',
    size: file.size,
    blob: file,
    updatedAt: Date.now()
  };

  await db.publicMedia.put(item);
  notifyPublicMediaChange();
  return stripBlob(item);
}

export async function deletePublicMediaVideo(id: PublicMediaSlotId): Promise<void> {
  await db.publicMedia.delete(id);
  notifyPublicMediaChange();
}

export function formatMediaFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Mo';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${kb} Ko`;
  }
  return `${mb.toFixed(1).replace('.', ',')} Mo`;
}
