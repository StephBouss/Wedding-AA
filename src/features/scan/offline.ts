/**
 * Mode hors ligne du scanner (IndexedDB via idb-keyval).
 *  - `snapshot` : copie locale de la liste des billets (jeton, nom, places…)
 *  - `queue`    : validations faites hors ligne, à synchroniser
 * Chaque validation a un `client_id` unique : la synchronisation peut être
 * rejouée sans risque de compter deux fois la même entrée.
 */
import { createStore, del, get, set } from 'idb-keyval';
import type { Guest, ScanStatus } from '@/lib/api';

const store = createStore('mariage-scanner', 'kv');

export type Pending = { client_id: string; token: string; count: number; scanned_at: string };
export type Snapshot = { generated_at: string; guests: Guest[] };

export const loadSnapshot = () => get<Snapshot>('snapshot', store).then((s) => s ?? null);
export const saveSnapshot = (s: Snapshot) => set('snapshot', s, store);
/** Efface la liste locale (déconnexion) ; les validations non synchronisées sont gardées */
export const clearSnapshot = () => del('snapshot', store).catch(() => {});
export const loadQueue = () => get<Pending[]>('queue', store).then((q) => q ?? []);
export const saveQueue = (q: Pending[]) => set('queue', q, store);

/** Applique les validations en attente sur une liste reçue du serveur */
export function applyQueue(guests: Guest[], queue: Pending[]): Guest[] {
  if (!queue.length) return guests;
  const byToken = new Map(guests.map((g) => [g.token, { ...g }]));
  for (const p of queue) {
    const g = byToken.get(p.token);
    if (!g) continue;
    g.checked_in_count = Math.min(g.party_size, g.checked_in_count + p.count);
    g.remaining = g.party_size - g.checked_in_count;
    g.first_checked_in_at ??= p.scanned_at;
    g.last_checked_in_at = p.scanned_at;
  }
  return [...byToken.values()];
}

export const statusOf = (g: Guest): ScanStatus =>
  g.confirmed === false // billet pas encore validé par les mariés
    ? 'pending'
    : g.checked_in_count === 0
      ? 'valid'
      : g.checked_in_count < g.party_size
        ? 'partial'
        : 'complete';

/**
 * Lit un QR code : URL …/billet/<jeton>?ref=<référence>, ou jeton seul.
 * La référence est absente des anciens QR codes.
 */
export function parseQr(text: string): { token: string; ref: string | null } | null {
  const t = text.trim();
  const m = t.match(/\/billet\/([A-Za-z0-9_-]{16,})/);
  const token = m ? m[1] : /^[A-Za-z0-9_-]{16,}$/.test(t) ? t : null;
  if (!token) return null;
  const r = t.match(/[?&]ref=([A-Za-z0-9-]{1,20})/);
  return { token, ref: r ? r[1].toUpperCase() : null };
}

/** Recherche locale par référence : « AA-012 », « aa 12 », « 12 » */
export function matchesRef(ref: string | undefined, q: string): boolean {
  const c = q.toLowerCase().replace(/[\s-]/g, '');
  return !!ref && /\d/.test(c) && ref.toLowerCase().replace(/-/g, '').includes(c);
}

export function uuid(): string {
  const c: Crypto = globalThis.crypto;
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Bip + vibration à la détection (le contexte audio est débloqué au 1er toucher) */
let audio: AudioContext | null = null;
export function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {
    /* pas de son */
  }
}
export function feedback(kind: 'ok' | 'warn' | 'error') {
  try {
    navigator.vibrate?.(kind === 'ok' ? 120 : kind === 'warn' ? [80, 60, 80] : [250, 80, 250]);
  } catch {
    /* pas de vibration (iPhone) */
  }
  if (!audio) return;
  const freq = kind === 'ok' ? 1046 : kind === 'warn' ? 660 : 220;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = freq;
  o.type = kind === 'error' ? 'square' : 'sine';
  g.gain.setValueAtTime(0.25, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (kind === 'error' ? 0.45 : 0.18));
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.5);
}
