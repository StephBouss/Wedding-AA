/**
 * Passerelle RPC : le navigateur appelle POST /api/rpc/<fonction> avec un
 * objet JSON d'arguments ; on exécute la fonction SQL correspondante.
 *
 * Sécurité :
 *  - seules les fonctions de cette liste sont appelables (liste blanche) ;
 *  - les arguments sont typés et passés en paramètres ($1, $2…), jamais
 *    concaténés dans le SQL ;
 *  - les règles métier (capacité, PIN, sessions…) sont dans les fonctions
 *    SQL elles-mêmes (db/migrations) ;
 *  - la chaîne de connexion à la base ne quitte jamais le serveur.
 */

const FUNCTIONS: Record<string, Record<string, string>> = {
  get_public_status: {},
  register_guest: { p_full_name: 'text', p_phone: 'text', p_party_size: 'int', p_companions: 'text', p_message: 'text', p_website: 'text', p_invite_code: 'text' },
  get_invitation: { p_code: 'text' },
  get_ticket: { p_token: 'text' },
  find_ticket_by_phone: { p_phone: 'text' },
  staff_login: { p_role: 'text', p_pin: 'text' },
  hostess_set_pin: { p_pin: 'text', p_new_pin: 'text' },
  staff_logout: { p_session: 'text' },
  staff_check: { p_session: 'text' },
  scan_ticket: { p_token: 'text', p_session: 'text' },
  check_in: { p_token: 'text', p_session: 'text', p_count: 'int', p_client_id: 'uuid', p_scanned_at: 'timestamptz' },
  search_guests: { p_query: 'text', p_session: 'text' },
  get_live_stats: { p_session: 'text' },
  hostess_snapshot: { p_session: 'text' },
  admin_overview: { p_session: 'text' },
  admin_add_guest: { p_session: 'text', p_full_name: 'text', p_phone: 'text', p_party_size: 'int', p_companions: 'text', p_table_number: 'text' },
  admin_update_guest: {
    p_session: 'text',
    p_id: 'uuid',
    p_full_name: 'text',
    p_phone: 'text',
    p_party_size: 'int',
    p_companions: 'text',
    p_checked_in_count: 'int',
    p_table_number: 'text',
    p_confirmed: 'boolean',
  },
  admin_create_invitation: { p_session: 'text', p_label: 'text' },
  admin_delete_invitation: { p_session: 'text', p_id: 'uuid' },
  admin_delete_guest: { p_session: 'text', p_id: 'uuid' },
  admin_rename_hostess: { p_session: 'text', p_id: 'int', p_name: 'text' },
  admin_set_scanner_access: { p_session: 'text', p_mode: 'text' },
  admin_hostess_pin: { p_session: 'text', p_id: 'int', p_action: 'text' },
  admin_update_settings: { p_session: 'text', p_capacity: 'int', p_max_party_size: 'int', p_rsvp_open: 'boolean', p_rsvp_deadline: 'timestamptz' },
};

/** Exécute `query` avec `params`, dans une transaction où request.headers = headersJson */
export type Exec = (query: string, params: (string | null)[], headersJson: string) => Promise<unknown>;

export type RpcResponse = { status: number; body: unknown };

const MAX_STRING = 2000;

export async function handleRpc(fn: string, rawBody: unknown, clientIp: string, exec: Exec): Promise<RpcResponse> {
  const spec = Object.prototype.hasOwnProperty.call(FUNCTIONS, fn) ? FUNCTIONS[fn] : undefined;
  if (!spec) return { status: 404, body: { code: 'not_found', message: 'Fonction inconnue' } };

  const args = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? (rawBody as Record<string, unknown>) : {};
  const names: string[] = [];
  const params: (string | null)[] = [];
  for (const [name, type] of Object.entries(spec)) {
    if (!(name in args)) continue;
    const v = args[name];
    if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) {
      return { status: 400, body: { code: 'bad_request', message: `Argument invalide : ${name}` } };
    }
    const s = v === null ? null : String(v);
    if (s !== null && s.length > MAX_STRING) return { status: 400, body: { code: 'bad_request', message: 'Argument trop long' } };
    params.push(s);
    names.push(`${name} => $${params.length}::${type}`);
  }

  const query = `select public.${fn}(${names.join(', ')}) as r`;
  try {
    const r = await exec(query, params, JSON.stringify({ 'x-forwarded-for': clientIp }));
    return { status: 200, body: r ?? null };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err.code === '28000') return { status: 401, body: { code: '28000', message: 'unauthorized' } };
    // valeur mal formée (ex. uuid invalide) → requête invalide
    if (err.code?.startsWith('22')) return { status: 400, body: { code: err.code, message: 'Valeur invalide' } };
    console.error(`[rpc ${fn}]`, err.code, err.message);
    return { status: 500, body: { code: 'server_error', message: 'Erreur serveur' } };
  }
}

/** Adaptateur Neon (driver HTTP serverless) */
export async function neonExec(databaseUrl: string): Promise<Exec> {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(databaseUrl);
  return async (query, params, headersJson) => {
    const results = await sql.transaction([
      sql.query(`select set_config('request.headers', $1, true)`, [headersJson]),
      sql.query(query, params),
    ]);
    const rows = results[1] as unknown as { r: unknown }[];
    return rows[0]?.r ?? null;
  };
}
