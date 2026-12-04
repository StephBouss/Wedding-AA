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
  | { status: 'duplicate' | 'closed' | 'deadline' | 'invalid_phone' | 'rate_limited' | 'invalid_invite' | 'invite_used' }
  | { status: 'full'; remaining: number }
  | { status: 'invalid'; field?: string; max?: number };

export type Ticket = {
  /** numéro de référence lisible (« AA-012 »), aussi inscrit dans le QR code */
  ref?: string;
  full_name: string;
  party_size: number;
  companions: string | null;
  table_number?: string | null;
  /** false tant que les mariés n'ont pas validé le billet (absent = ancien serveur : validé) */
  confirmed?: boolean;
  checked_in_count: number;
};

/** État d'un lien d'invitation personnel */
export type InvitationStatus = { status: 'ok' | 'used' | 'invalid' };

export type Invitation = {
  id: string;
  code: string;
  label: string | null;
  created_at: string;
  used_at: string | null;
  guest_id: string | null;
  guest_name: string | null;
};

/** Entrée validée : combien de personnes, quand, par qui */
export type CheckinEntry = { count: number; at: string; by: string | null; hostess_id: number | null };

export type Guest = {
  id: string;
  token: string;
  /** numéro de référence lisible (« AA-012 ») */
  ref?: string;
  full_name: string;
  party_size: number;
  companions: string | null;
  /** Attribué par l'administrateur (« 12 », « Honneur »…) */
  table_number?: string | null;
  /** Billet validé par les mariés (sinon : en attente, refusé à l'entrée) */
  confirmed?: boolean;
  checked_in_count: number;
  remaining: number;
  first_checked_in_at: string | null;
  last_checked_in_at: string | null;
  /** dernière hôtesse (ou « Les mariés ») à avoir validé une entrée */
  checked_in_by?: string | null;
  /** historique des entrées (admin) */
  checkins?: CheckinEntry[];
  /** numéro complet : mariés seulement */
  phone?: string;
  /** 4 derniers chiffres du numéro : ce que reçoivent les hôtesses */
  phone_hint?: string;
  message?: string | null;
  created_at?: string;
  confirmed_at?: string | null;
  /** Libellé du lien d'invitation utilisé pour s'inscrire */
  invitation_label?: string | null;
};

export type ScanStatus = 'valid' | 'partial' | 'complete' | 'pending' | 'invalid';
export type ScanResult = { status: ScanStatus; guest?: Guest };
export type CheckInResult =
  | { status: 'ok'; guest: Guest; replayed?: boolean }
  | { status: 'exceeds' | 'pending'; guest: Guest }
  | { status: 'invalid' | 'invalid_count' };

/** Hôtesse connectée */
export type StaffWho = { id: number; name: string } | null;

export type LoginResult =
  | { status: 'ok'; session: string; role: 'hostess' | 'admin'; expires_at: string; hostess?: StaffWho }
  /** 1re connexion d'une hôtesse : son code provisoire doit être remplacé */
  | { status: 'change_required'; hostess: StaffWho }
  | { status: 'invalid_pin' | 'rate_limited' | 'not_configured' | 'invalid' | 'scanner_closed' };

export type LiveStats = { guests: number; reserved: number; checked_in: number; capacity: number };

export type AdminSettings = {
  capacity: number;
  max_party_size: number;
  rsvp_open: boolean;
  rsvp_deadline: string | null;
  /** places par table (le serveur refuse un placement au-delà) */
  seats_per_table?: number;
  hostess_pin_set: boolean;
  /** accès des hôtesses au scanner : auto = jour J seulement */
  scanner_access?: ScannerAccess;
  scanner_from?: string;
  scanner_to?: string;
  /** les hôtesses peuvent-elles se connecter en ce moment ? */
  scanner_open?: boolean;
};
export type ScannerAccess = 'auto' | 'open' | 'closed';
/** Profil d'hôtesse (10 au total) ; son code PIN n'est jamais renvoyé, sauf à la génération */
export type Hostess = {
  id: number;
  name: string;
  pin_set: boolean;
  pin_set_at: string | null;
  /** code provisoire des mariés, pas encore remplacé par l'hôtesse */
  pin_temporary?: boolean;
  /** entrées validées / personnes entrées */
  scans: number;
  people: number;
  last_scan_at: string | null;
};
export type AdminOverview = { settings: AdminSettings; guests: Guest[]; invitations?: Invitation[]; hostesses?: Hostess[] };
export type SimpleStatus = { status: string; field?: string };
/** Placement refusé : la table n'a plus assez de places libres */
export type TableFull = { status: 'table_full'; field: 'table_number'; table: string; free: number; seats: number };

// ---------- Invités -----------------------------------------------------------

export const api = {
  publicStatus: () => rpc<PublicStatus>('get_public_status'),

  getInvitation: (code: string) => rpc<InvitationStatus>('get_invitation', { p_code: code }),

  // Inscription avec un lien d'invitation personnel (consommé par le serveur).
  // Toujours 1 place : seul l'administrateur peut passer un billet à 2 places.
  register: (p: { inviteCode: string; fullName: string; phone: string; message: string; website: string }) =>
    rpc<RegisterResult>('register_guest', {
      p_full_name: p.fullName,
      p_phone: p.phone,
      p_party_size: 1,
      p_companions: null,
      p_message: p.message || null,
      p_website: p.website || null,
      p_invite_code: p.inviteCode,
    }),

  getTicket: (token: string) => rpc<Ticket | null>('get_ticket', { p_token: token }),

  findTicket: (phone: string) =>
    rpc<{ status: 'ok'; token: string } | { status: 'not_found' | 'invalid_phone' | 'rate_limited' }>('find_ticket_by_phone', {
      p_phone: phone,
    }),

  // ---------- Personnel -------------------------------------------------------
  login: (role: 'hostess' | 'admin', pin: string) => rpc<LoginResult>('staff_login', { p_role: role, p_pin: pin }),
  /** 1re connexion : l'hôtesse remplace son code provisoire par le sien (6 chiffres) */
  setHostessPin: (pin: string, newPin: string) =>
    rpc<LoginResult | { status: 'invalid_format' | 'weak' }>('hostess_set_pin', { p_pin: pin, p_new_pin: newPin }),
  logout: (session: string) => rpc<void>('staff_logout', { p_session: session }),
  checkSession: (session: string) => rpc<{ valid: boolean; role?: string; hostess?: StaffWho }>('staff_check', { p_session: session }),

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
  adminAddGuest: (session: string, g: { fullName: string; phone: string; partySize: number; companions: string; tableNumber: string }) =>
    rpc<RegisterResult | TableFull>('admin_add_guest', {
      p_session: session,
      p_full_name: g.fullName,
      p_phone: g.phone,
      p_party_size: g.partySize,
      p_companions: g.companions || null,
      p_table_number: g.tableNumber.trim() || null,
    }),
  adminUpdateGuest: (
    session: string,
    g: {
      id: string;
      fullName: string;
      phone: string;
      partySize: number;
      companions: string;
      checkedIn: number;
      tableNumber: string;
      /** true : valider le billet · false : le remettre en attente · absent : inchangé */
      confirmed?: boolean;
    },
  ) =>
    rpc<SimpleStatus | TableFull>('admin_update_guest', {
      p_session: session,
      p_id: g.id,
      p_full_name: g.fullName,
      p_phone: g.phone,
      p_party_size: g.partySize,
      p_companions: g.companions || null,
      p_checked_in_count: g.checkedIn,
      p_table_number: g.tableNumber.trim() || null,
      ...(g.confirmed === undefined ? {} : { p_confirmed: g.confirmed }),
    }),
  adminCreateInvitation: (session: string, label: string) =>
    rpc<{ status: 'ok'; invitation: Invitation } | { status: 'invalid'; field?: string }>('admin_create_invitation', {
      p_session: session,
      p_label: label.trim() || null,
    }),
  adminDeleteInvitation: (session: string, id: string) => rpc<SimpleStatus>('admin_delete_invitation', { p_session: session, p_id: id }),
  adminRenameHostess: (session: string, id: number, name: string) =>
    rpc<SimpleStatus>('admin_rename_hostess', { p_session: session, p_id: id, p_name: name }),
  /** 'generate' : nouveau code (renvoyé une seule fois) · 'clear' : plus de code */
  adminSetScannerAccess: (session: string, mode: ScannerAccess) =>
    rpc<{ status: 'ok'; open: boolean } | { status: 'invalid' }>('admin_set_scanner_access', { p_session: session, p_mode: mode }),
  adminHostessPin: (session: string, id: number, action: 'generate' | 'clear') =>
    rpc<{ status: 'ok'; pin: string | null } | { status: 'invalid' | 'not_found' | 'error' }>('admin_hostess_pin', {
      p_session: session,
      p_id: id,
      p_action: action,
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
