/**
 * Accès au serveur : uniquement des fonctions RPC (POST /api/rpc/<fonction>),
 * exécutées côté serveur dans la base Neon. Aucune table n'est lisible
 * depuis le navigateur et la connexion à la base n'y est jamais exposée.
 */

export class NetworkError extends Error {
  constructor() {
    super('Connexion impossible. Vérifiez votre réseau et réessayez.');
  }
}
export class UnauthorizedError extends Error {
  constructor() {
    super('Session expirée. Saisissez à nouveau le code PIN.');
  }
}
const TIMEOUT_MS = 10_000; // une connexion lente ne bloque pas l'écran indéfiniment

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetworkError();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`/api/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: ctrl.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) {
    // 502/503/504 : passerelle ou réseau indisponible → traité comme hors ligne
    if (res.status >= 502) throw new NetworkError();
    console.error(fn, res.status, await res.text().catch(() => ''));
    throw new Error('Une erreur est survenue. Merci de réessayer dans un instant.');
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new NetworkError();
  }
}

// ---------- Types -----------------------------------------------------------

export type PublicStatus = {
  rsvp_open: boolean;
  rsvp_deadline: string | null;
  max_party_size: number;
  remaining: number;
  accepting: boolean;
  reason: 'closed' | 'deadline' | 'full' | null;
};

export type RegisterResult =
  | { status: 'ok'; token: string }
  | { status: 'duplicate' | 'closed' | 'deadline' | 'invalid_phone' | 'rate_limited' }
  | { status: 'full'; remaining: number }
  | { status: 'invalid'; field?: string; max?: number };

export type Ticket = {
  full_name: string;
  party_size: number;
  companions: string | null;
  checked_in_count: number;
};

export type Guest = {
  id: string;
  token: string;
  full_name: string;
  party_size: number;
  companions: string | null;
  checked_in_count: number;
  remaining: number;
  first_checked_in_at: string | null;
  last_checked_in_at: string | null;
  phone?: string;
  message?: string | null;
  created_at?: string;
};

export type ScanStatus = 'valid' | 'partial' | 'complete' | 'invalid';
export type ScanResult = { status: ScanStatus; guest?: Guest };
export type CheckInResult =
  | { status: 'ok'; guest: Guest; replayed?: boolean }
  | { status: 'exceeds'; guest: Guest }
  | { status: 'invalid' | 'invalid_count' };

export type LoginResult =
  | { status: 'ok'; session: string; role: 'hostess' | 'admin'; expires_at: string }
  | { status: 'invalid_pin' | 'rate_limited' | 'not_configured' | 'invalid' };

export type LiveStats = { guests: number; reserved: number; checked_in: number; capacity: number };

export type AdminSettings = {
  capacity: number;
  max_party_size: number;
  rsvp_open: boolean;
  rsvp_deadline: string | null;
  hostess_pin_set: boolean;
};
export type AdminOverview = { settings: AdminSettings; guests: Guest[] };
export type SimpleStatus = { status: string; field?: string };

// ---------- Invités -----------------------------------------------------------

export const api = {
  publicStatus: () => rpc<PublicStatus>('get_public_status'),

  register: (p: { fullName: string; phone: string; partySize: number; companions: string; message: string; website: string }) =>
    rpc<RegisterResult>('register_guest', {
      p_full_name: p.fullName,
      p_phone: p.phone,
      p_party_size: p.partySize,
      p_companions: p.companions || null,
      p_message: p.message || null,
      p_website: p.website || null,
    }),

  getTicket: (token: string) => rpc<Ticket | null>('get_ticket', { p_token: token }),

  findTicket: (phone: string) =>
    rpc<{ status: 'ok'; token: string } | { status: 'not_found' | 'invalid_phone' | 'rate_limited' }>('find_ticket_by_phone', {
      p_phone: phone,
    }),

  // ---------- Personnel -------------------------------------------------------
  login: (role: 'hostess' | 'admin', pin: string) => rpc<LoginResult>('staff_login', { p_role: role, p_pin: pin }),
  logout: (session: string) => rpc<void>('staff_logout', { p_session: session }),
  checkSession: (session: string) => rpc<{ valid: boolean; role?: string }>('staff_check', { p_session: session }),

  scan: (token: string, session: string) => rpc<ScanResult>('scan_ticket', { p_token: token, p_session: session }),
  checkIn: (token: string, session: string, count: number, clientId?: string, scannedAt?: string) =>
    rpc<CheckInResult>('check_in', {
      p_token: token,
      p_session: session,
      p_count: count,
      p_client_id: clientId ?? null,
      p_scanned_at: scannedAt ?? null,
    }),
  search: (query: string, session: string) => rpc<Guest[]>('search_guests', { p_query: query, p_session: session }),
  liveStats: (session: string) => rpc<LiveStats>('get_live_stats', { p_session: session }),
  snapshot: (session: string) => rpc<{ generated_at: string; guests: Guest[] }>('hostess_snapshot', { p_session: session }),

  // ---------- Admin -----------------------------------------------------------
  adminOverview: (session: string) => rpc<AdminOverview>('admin_overview', { p_session: session }),
  adminAddGuest: (session: string, g: { fullName: string; phone: string; partySize: number; companions: string }) =>
    rpc<RegisterResult>('admin_add_guest', {
      p_session: session,
      p_full_name: g.fullName,
      p_phone: g.phone,
      p_party_size: g.partySize,
      p_companions: g.companions || null,
    }),
  adminUpdateGuest: (
    session: string,
    g: { id: string; fullName: string; phone: string; partySize: number; companions: string; checkedIn: number },
  ) =>
    rpc<SimpleStatus>('admin_update_guest', {
      p_session: session,
      p_id: g.id,
      p_full_name: g.fullName,
      p_phone: g.phone,
      p_party_size: g.partySize,
      p_companions: g.companions || null,
      p_checked_in_count: g.checkedIn,
    }),
  adminDeleteGuest: (session: string, id: string) => rpc<SimpleStatus>('admin_delete_guest', { p_session: session, p_id: id }),
  adminUpdateSettings: (session: string, s: { capacity: number; maxPartySize: number; rsvpOpen: boolean; deadline: string | null }) =>
    rpc<SimpleStatus>('admin_update_settings', {
      p_session: session,
      p_capacity: s.capacity,
      p_max_party_size: s.maxPartySize,
      p_rsvp_open: s.rsvpOpen,
      p_rsvp_deadline: s.deadline,
    }),
};

/** Message d'erreur lisible pour l'utilisateur */
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Une erreur est survenue. Merci de réessayer.';
