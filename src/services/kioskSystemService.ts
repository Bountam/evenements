import { getCompanionEndpoint } from '../utils/sqliteBackup';

export type KioskDisplayMode = 'extend' | 'mirror' | 'internal' | 'external';

export interface KioskWifiNetwork {
  ssid: string;
  signal: number;
  security: string;
  inUse: boolean;
}

export interface KioskAudioSink {
  name: string;
  description: string;
  isDefault: boolean;
}

export interface KioskDisplayOutput {
  name: string;
  description: string;
  enabled: boolean;
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface KioskDebianSecurityStatus {
  enabled: boolean;
  rebootRequired: boolean;
  lastRunAt: string | null;
}

export type KioskUpdateState =
  | 'idle'
  | 'up_to_date'
  | 'downloading'
  | 'staged'
  | 'applying'
  | 'rollback'
  | 'error';

export interface KioskUpdateStatus {
  ok: boolean;
  updaterInstalled: boolean;
  running: boolean;
  state: KioskUpdateState | string;
  installedVersion: string;
  remoteVersion: string | null;
  stagedVersion: string | null;
  lastCheckedAt: string | null;
  lastAppliedAt: string | null;
  lastAppliedVersion: string | null;
  needsReload: boolean;
  error: string | null;
  message: string | null;
  debianSecurity?: KioskDebianSecurityStatus;
}

export interface KioskSystemStatus {
  ok: boolean;
  available: boolean;
  platform?: string;
  hostname?: string;
  batteryPct?: number | null;
  onAcPower?: boolean | null;
  network?: {
    wifiEnabled: boolean;
    activeSsid: string | null;
    activeWifiDevice: string | null;
    ipAddress: string | null;
  };
  audio?: {
    volumePct: number | null;
    muted: boolean;
    defaultSink: string | null;
    sinks: KioskAudioSink[];
  };
  displays?: KioskDisplayOutput[];
  updates?: KioskUpdateStatus;
  error?: string;
}

const UNAVAILABLE_STATUS: KioskSystemStatus = { ok: true, available: false };

async function callSystemJson<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T | null> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return null;
  const url = `${endpoint.base}${path}?cle=${encodeURIComponent(endpoint.key)}`;
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      cache: 'no-store',
      headers: options.body !== undefined ? { 'Content-Type': 'text/plain' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
    if (res.status === 404) return null;
    return (await res.json().catch(() => null)) as T | null;
  } catch {
    return null;
  }
}

export async function fetchKioskSystemStatus(): Promise<KioskSystemStatus> {
  const data = await callSystemJson<KioskSystemStatus>('/system/status');
  if (!data || !data.ok || !data.available) return UNAVAILABLE_STATUS;
  return data;
}

export async function scanKioskWifi(): Promise<{
  ok: boolean;
  networks: KioskWifiNetwork[];
  error?: string;
}> {
  const data = await callSystemJson<{
    ok: boolean;
    available?: boolean;
    networks?: KioskWifiNetwork[];
    error?: string;
  }>('/system/wifi/scan');
  if (!data) {
    return { ok: false, networks: [], error: 'Compagnon système Linux inaccessible.' };
  }
  return {
    ok: Boolean(data.ok),
    networks: Array.isArray(data.networks) ? data.networks : [],
    error: data.error
  };
}

export async function connectKioskWifi(
  ssid: string,
  password?: string
): Promise<{ ok: boolean; ssid?: string; error?: string }> {
  const data = await callSystemJson<{ ok: boolean; ssid?: string; error?: string }>(
    '/system/wifi/connect',
    { method: 'POST', body: { ssid, password: password || '' } }
  );
  if (!data) {
    return { ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  return { ok: Boolean(data.ok), ssid: data.ssid, error: data.error };
}

export async function disconnectKioskWifi(
  device?: string
): Promise<{ ok: boolean; error?: string }> {
  const data = await callSystemJson<{ ok: boolean; error?: string }>(
    '/system/wifi/disconnect',
    { method: 'POST', body: { device: device || '' } }
  );
  if (!data) {
    return { ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  return { ok: Boolean(data.ok), error: data.error };
}

export async function updateKioskAudio(patch: {
  sink?: string;
  volumePct?: number;
  muted?: boolean;
}): Promise<KioskSystemStatus & { error?: string }> {
  const data = await callSystemJson<KioskSystemStatus & { error?: string }>(
    '/system/audio/volume',
    { method: 'POST', body: patch }
  );
  if (!data) {
    return { ...UNAVAILABLE_STATUS, ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  return data;
}

export async function applyKioskDisplayMode(
  mode: KioskDisplayMode
): Promise<KioskSystemStatus & { error?: string }> {
  const data = await callSystemJson<KioskSystemStatus & { error?: string }>(
    '/system/displays/apply',
    { method: 'POST', body: { mode } }
  );
  if (!data) {
    return { ...UNAVAILABLE_STATUS, ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  return data;
}

export async function triggerKioskPower(
  action: 'poweroff' | 'reboot'
): Promise<{ ok: boolean; error?: string }> {
  const data = await callSystemJson<{ ok: boolean; error?: string }>(
    '/system/power',
    { method: 'POST', body: { action } }
  );
  if (!data) {
    return { ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  return { ok: Boolean(data.ok), error: data.error };
}

export async function fetchKioskUpdateStatus(): Promise<KioskUpdateStatus | null> {
  const data = await callSystemJson<KioskUpdateStatus>('/system/update/status');
  if (!data || !data.ok) return null;
  return data;
}

export async function triggerKioskUpdate(
  mode: 'manual' | 'auto' = 'manual'
): Promise<{ ok: boolean; status?: KioskUpdateStatus; error?: string }> {
  const data = await callSystemJson<(KioskUpdateStatus & { error?: string }) | { ok: false; error?: string }>(
    '/system/update/trigger',
    { method: 'POST', body: { mode } }
  );
  if (!data) {
    return { ok: false, error: 'Compagnon système Linux inaccessible.' };
  }
  if (!data.ok) {
    return { ok: false, error: data.error || 'Impossible de lancer la mise à jour.' };
  }
  return { ok: true, status: data as KioskUpdateStatus };
}

export async function reportKioskSessionActivity(busy: boolean): Promise<void> {
  if (!getCompanionEndpoint()) return;
  await callSystemJson('/system/activity', { method: 'POST', body: { busy } });
}
