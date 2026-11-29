import { getCompanionEndpoint } from './sqliteBackup';
import { versionCodeDe, type ApkPret } from '../net/miseAJour';

// Lien direct public vers l'APK de la dernière Release GitHub (utilisable lorsque la tablette a Internet)
export const GITHUB_DIRECT_APK_URL =
  'https://github.com/Bountam/evenements/releases/latest/download/InsertechEvenements-Android.apk';

export interface CachedApkMeta {
  version: string;
  versionCode: number;
  sha256: string;
  size: number;
  updatedAt: number;
}

export interface LanApkUrl {
  nom: string;
  adresse: string;
  url: string;
}

export interface PcApkStatus {
  ok: boolean;
  error?: string;
  cached: CachedApkMeta | null;
  lan: {
    running: boolean;
    port: number;
    urls: LanApkUrl[];
  };
}

export function isPcApkCompanionAvailable(): boolean {
  return Boolean(getCompanionEndpoint());
}

async function callCompanionJson(
  path: string,
  init?: RequestInit & { queryExtra?: string }
): Promise<PcApkStatus | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  const suffix = init?.queryExtra ? `&${init.queryExtra}` : '';
  try {
    const res = await fetch(`${endpoint.base}${path}?cle=${encodeURIComponent(endpoint.key)}${suffix}`, {
      cache: 'no-store',
      ...init,
    });
    return (await res.json()) as PcApkStatus;
  } catch {
    return null;
  }
}

export async function getCachedApkStatus(): Promise<PcApkStatus | null> {
  return callCompanionJson('/apk/status', { method: 'GET' });
}

export async function syncGithubApkOnPc(): Promise<PcApkStatus | null> {
  return callCompanionJson('/apk/sync-github', { method: 'POST' });
}

export async function uploadLocalApkToPc(bytes: Uint8Array, version: string): Promise<PcApkStatus | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  try {
    const body = new Uint8Array(bytes).buffer;
    const res = await fetch(
      `${endpoint.base}/apk/upload?cle=${encodeURIComponent(endpoint.key)}&version=${encodeURIComponent(version.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body,
      }
    );
    return (await res.json()) as PcApkStatus;
  } catch {
    return null;
  }
}

export async function startLanApkServer(): Promise<PcApkStatus | null> {
  return callCompanionJson('/apk/lan/start', { method: 'POST' });
}

export async function stopLanApkServer(): Promise<PcApkStatus | null> {
  return callCompanionJson('/apk/lan/stop', { method: 'POST' });
}

export async function loadCachedApkForLanPush(): Promise<ApkPret | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  const status = await getCachedApkStatus();
  if (!status?.ok || !status.cached) return null;
  const code = status.cached.versionCode || versionCodeDe(status.cached.version);
  if (!code) return null;
  try {
    const res = await fetch(`${endpoint.base}/apk/bytes?cle=${encodeURIComponent(endpoint.key)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const octets = new Uint8Array(await res.arrayBuffer());
    if (octets.length < 4 || octets[0] !== 0x50 || octets[1] !== 0x4b) return null;
    return {
      octets,
      versionName: status.cached.version,
      versionCode: code,
      sha256: status.cached.sha256,
    };
  } catch {
    return null;
  }
}
