import type { PublicMediaSlotId, PublicShowcaseSlideId } from '../types';

export interface PublicShowcaseVideoSync {
  slotId: PublicMediaSlotId;
  fileName?: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  posterDataUrl?: string;
}

export interface PublicShowcaseState {
  eventId: string;
  masterId: string;
  masterRole: 'projector' | 'console' | 'mobile';
  activeSlideId: PublicShowcaseSlideId;
  slideIndex: number;
  slideCount: number;
  updatedAt: number;
  receivedAt?: number;
  video?: PublicShowcaseVideoSync;
}

type ShowcaseChannelPayload =
  | { type: 'SHOWCASE_STATE'; state: PublicShowcaseState; relayToLan?: boolean }
  | { type: 'SHOWCASE_CLOSED'; eventId: string; masterId: string }
  | { type: 'SHOWCASE_REQUEST'; eventId: string };

const SHOWCASE_CHANNEL_NAME = 'insertech_public_showcase_sync';

const latestStates = new Map<string, PublicShowcaseState>();
const posterCache = new Map<string, string>();
const stateListeners = new Set<(state: PublicShowcaseState | null, eventId: string) => void>();
const requestListeners = new Set<(eventId: string) => void>();

let channel: BroadcastChannel | null = null;
let lanBroadcaster: ((state: PublicShowcaseState) => void) | null = null;
let lanRequester: ((eventId: string) => void) | null = null;

function getPosterKey(eventId: string, video: PublicShowcaseVideoSync): string {
  return `${eventId}:${video.slotId}:${video.fileName || ''}`;
}

function hydrateWithCachedPoster(state: PublicShowcaseState): PublicShowcaseState {
  if (!state.video) return state;
  const key = getPosterKey(state.eventId, state.video);
  if (state.video.posterDataUrl) {
    posterCache.set(key, state.video.posterDataUrl);
    return state;
  }
  const cached = posterCache.get(key);
  if (!cached) return state;
  return {
    ...state,
    video: {
      ...state.video,
      posterDataUrl: cached,
    },
  };
}

function ensureChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  channel = new BroadcastChannel(SHOWCASE_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<ShowcaseChannelPayload>) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'SHOWCASE_STATE' && data.state?.eventId) {
      const hydrated = { ...hydrateWithCachedPoster(data.state), receivedAt: Date.now() };
      latestStates.set(hydrated.eventId, hydrated);
      stateListeners.forEach((cb) => cb(hydrated, hydrated.eventId));
      // Si l'instance maître vit dans une fenêtre enfant (?vue=public), le host PC relaie vers les tablettes LAN (sans écho retour).
      if (lanBroadcaster && data.relayToLan !== false) {
        lanBroadcaster(data.state);
      }
    } else if (data.type === 'SHOWCASE_CLOSED' && data.eventId) {
      const current = latestStates.get(data.eventId);
      if (current && current.masterId === data.masterId) {
        latestStates.delete(data.eventId);
        stateListeners.forEach((cb) => cb(null, data.eventId));
      }
    } else if (data.type === 'SHOWCASE_REQUEST' && data.eventId) {
      requestListeners.forEach((cb) => cb(data.eventId));
    }
  };
  return channel;
}

export function registerPublicShowcaseLanTransport(hooks: {
  broadcastState?: ((state: PublicShowcaseState) => void) | null;
  requestState?: ((eventId: string) => void) | null;
}): void {
  if (hooks.broadcastState !== undefined) {
    lanBroadcaster = hooks.broadcastState;
  }
  if (hooks.requestState !== undefined) {
    lanRequester = hooks.requestState;
  }
  ensureChannel();
}

export function publishPublicShowcaseState(state: PublicShowcaseState): void {
  const hydrated = { ...hydrateWithCachedPoster(state), receivedAt: Date.now() };
  latestStates.set(hydrated.eventId, hydrated);
  stateListeners.forEach((cb) => cb(hydrated, hydrated.eventId));
  ensureChannel()?.postMessage({
    type: 'SHOWCASE_STATE',
    state,
    relayToLan: true
  } satisfies ShowcaseChannelPayload);
  if (lanBroadcaster) {
    lanBroadcaster(state);
  }
}

export function applyRemotePublicShowcaseState(state: PublicShowcaseState): void {
  if (!state?.eventId) return;
  const hydrated = { ...hydrateWithCachedPoster(state), receivedAt: Date.now() };
  latestStates.set(hydrated.eventId, hydrated);
  stateListeners.forEach((cb) => cb(hydrated, hydrated.eventId));
  ensureChannel()?.postMessage({
    type: 'SHOWCASE_STATE',
    state: hydrated,
    relayToLan: false
  } satisfies ShowcaseChannelPayload);
}

export function announcePublicShowcaseClosed(eventId: string, masterId: string): void {
  const current = latestStates.get(eventId);
  if (current && current.masterId === masterId) {
    latestStates.delete(eventId);
    stateListeners.forEach((cb) => cb(null, eventId));
  }
  ensureChannel()?.postMessage({ type: 'SHOWCASE_CLOSED', eventId, masterId } satisfies ShowcaseChannelPayload);
}

export function requestPublicShowcaseState(eventId: string): void {
  if (!eventId) return;
  requestListeners.forEach((cb) => cb(eventId));
  ensureChannel()?.postMessage({ type: 'SHOWCASE_REQUEST', eventId } satisfies ShowcaseChannelPayload);
  if (lanRequester) {
    lanRequester(eventId);
  }
}

export function subscribePublicShowcaseState(
  listener: (state: PublicShowcaseState | null, eventId: string) => void
): () => void {
  ensureChannel();
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function subscribePublicShowcaseRequests(listener: (eventId: string) => void): () => void {
  ensureChannel();
  requestListeners.add(listener);
  return () => {
    requestListeners.delete(listener);
  };
}

export function getLatestPublicShowcaseState(eventId: string): PublicShowcaseState | null {
  return latestStates.get(eventId) ?? null;
}

export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
