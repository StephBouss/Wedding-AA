// Tests de la migration SQL sur un Postgres embarqué (PGlite).
// Simule l'environnement Supabase (rôles anon/authenticated, schéma
// extensions, droits par défaut permissifs) puis vérifie les règles
// métier et la sécurité, en appelant les RPC avec le rôle `anon`.
//
// Lancer : npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const db = await PGlite.create({ extensions: { pgcrypto } });

// --- Simulation Supabase -------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema extensions;
  grant usage on schema public to anon, authenticated;
  -- Supabase accorde par défaut tous les droits sur les nouvelles tables :
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`);

const dir = 'db/migrations';
for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));

// --- Petit framework -----------------------------------------------------
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✔ ${name}`); }
  else { fail++; console.log(`  ✘ ${name} ${extra}`); }
};
const asAnon = async (sql, params = [], ip = '10.0.0.1') => {
  await db.exec(`reset role;`);
  await db.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-forwarded-for': ip })]);
  await db.exec(`set role anon;`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role;'); }
};
const rpc = async (fn, args = [], ip) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const r = await asAnon(`select public.${fn}(${ph}) as r`, args, ip);
  return r.rows[0].r;
};
const throws = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const admin = (sql, p) => db.query(sql, p); // superuser (équivalent SQL Editor)

// --- Sécurité : aucun accès direct ---------------------------------------
console.log('\nSécurité');
for (const t of ['guests', 'settings', 'checkins', 'staff_sessions', 'rate_limits']) {
  ok(`anon ne peut pas lire ${t}`, (await throws(() => asAnon(`select * from public.${t}`)))?.includes('permission denied'));
}
ok('anon ne peut pas écrire dans guests',
  (await throws(() => asAnon(`insert into public.guests(token, full_name, phone, party_size) values ('x','xx','+24100000000',1)`)))?.includes('permission denied'));
ok('anon ne peut pas appeler les fonctions privées',
  (await throws(() => asAnon(`select private.normalize_phone('077123456')`)))?.includes('permission denied'));

// --- Normalisation des téléphones ------------------------------------------
console.log('\nTéléphones');
const norm = async (p) => (await admin(`select private.normalize_phone($1) as n`, [p])).rows[0].n;
const cases = [
  ['077 12 34 56', '+24177123456'], ['+241 77 12 34 56', '+24177123456'], ['0024177123456', '+24177123456'],
  ['+241077123456', '+24177123456'], ['77-12-34-56', '+24177123456'], ['24166123456', '+24166123456'],
  ['+33 6 12 34 56 78', '+33612345678'], ['12', null], ['abc', null], ['+2417712', null],
];
for (const [i, o] of cases) ok(`${i} → ${o}`, (await norm(i)) === o, `(obtenu ${await norm(i)})`);

// --- Inscription -----------------------------------------------------------
console.log('\nInscription');
let r = await rpc('register_guest', ['Jean Mba', '077 12 34 56', 2, 'Marie Mba', 'Félicitations !', null]);
ok('inscription valide', r.status === 'ok' && r.token?.length >= 32, JSON.stringify(r));
const token1 = r.token;
ok('jeton URL-safe', /^[A-Za-z0-9_-]+$/.test(token1));

r = await rpc('register_guest', ['Autre Nom', '+241 77 12 34 56', 1, null, null, null]);
ok('doublon de téléphone (autre format) refusé', r.status === 'duplicate', JSON.stringify(r));
r = await rpc('register_guest', ['Robot', '066000000', 1, null, null, 'http://spam']);
ok('honeypot rempli refusé', r.status === 'invalid');
r = await rpc('register_guest', ['Trop Nombreux', '066000001', 3, null, null, null]);
ok('3 places refusées (max 2)', r.status === 'invalid' && r.field === 'party_size');
r = await rpc('register_guest', ['Mauvais Num', '12345', 1, null, null, null]);
ok('téléphone invalide refusé', r.status === 'invalid_phone');
r = await rpc('register_guest', ['A', '066000002', 1, null, null, null]);
ok('nom trop court refusé', r.status === 'invalid');

// Capacité
await admin(`update public.settings set capacity = 3`); // 2 déjà réservées → reste 1
r = await rpc('register_guest', ['Couple Plein', '066000003', 2, null, null, null]);
ok('capacité : 2 places refusées quand il en reste 1', r.status === 'full' && r.remaining === 1, JSON.stringify(r));
r = await rpc('register_guest', ['Solo Ok', '066000004', 1, null, null, null]);
ok('capacité : 1 place acceptée', r.status === 'ok');
const tokenSolo = r.token;
r = await rpc('get_public_status');
ok('statut public : complet', r.accepting === false && r.reason === 'full' && r.remaining === 0, JSON.stringify(r));
ok('statut public : aucune donnée personnelle', !JSON.stringify(r).includes('Mba'));
await admin(`update public.settings set capacity = 300`);

// Fermeture / date limite
await admin(`update public.settings set rsvp_open = false`);
r = await rpc('register_guest', ['Ferme Test', '066000005', 1, null, null, null]);
ok('inscriptions fermées', r.status === 'closed');
await admin(`update public.settings set rsvp_open = true, rsvp_deadline = now() - interval '1 minute'`);
r = await rpc('register_guest', ['Tard Test', '066000006', 1, null, null, null]);
ok('date limite dépassée', r.status === 'deadline');
await admin(`update public.settings set rsvp_deadline = now() + interval '10 days'`);

// --- Billet ----------------------------------------------------------------
console.log('\nBillet');
r = await rpc('get_ticket', [token1]);
ok('get_ticket renvoie le billet', r.full_name === 'Jean Mba' && r.party_size === 2);
ok('get_ticket ne renvoie pas le téléphone', !('phone' in r));
r = await rpc('get_ticket', ['jeton-bidon']);
ok('get_ticket jeton inconnu → null', r === null);
r = await rpc('find_ticket_by_phone', ['+24177123456']);
ok('retrouver par téléphone', r.status === 'ok' && r.token === token1);
r = await rpc('find_ticket_by_phone', ['066999999']);
ok('téléphone non inscrit', r.status === 'not_found');

// --- Personnel -------------------------------------------------------------
console.log('\nConnexion personnel');
r = await rpc('staff_login', ['hostess', '123456']);
ok('PIN non configuré', r.status === 'not_configured');
await db.exec(readFileSync('db/set-pins.sql', 'utf8')
  .replace('CHANGEZ-MOI-HOTESSES', '111111').replace('CHANGEZ-MOI-ADMIN', '999999'));
ok('PIN stocké haché', !(await admin(`select hostess_pin_hash h from public.settings`)).rows[0].h.includes('111111'));
r = await rpc('staff_login', ['hostess', '000000']);
ok('mauvais PIN refusé', r.status === 'invalid_pin');
r = await rpc('staff_login', ['hostess', '999999']);
ok('PIN admin refusé pour le rôle hôtesse', r.status === 'invalid_pin');
r = await rpc('staff_login', ['hostess', '111111']);
ok('bon PIN hôtesse', r.status === 'ok' && r.session);
const hs = r.session;
r = await rpc('staff_login', ['admin', '999999']);
const as = r.session;
ok('bon PIN admin', r.status === 'ok');

ok('scan sans session refusé', (await throws(() => rpc('scan_ticket', [token1, 'faux'])))?.includes('unauthorized'));
ok('admin_overview avec session hôtesse refusé', (await throws(() => rpc('admin_overview', [hs])))?.includes('unauthorized'));

// --- Scan & entrées --------------------------------------------------------
console.log('\nScanner');
r = await rpc('scan_ticket', [token1, hs]);
ok('scan valide', r.status === 'valid' && r.guest.full_name === 'Jean Mba' && r.guest.party_size === 2);
r = await rpc('scan_ticket', ['inconnu', hs]);
ok('billet invalide', r.status === 'invalid');
r = await rpc('check_in', [token1, hs, 1, null, null]);
ok('arrivée partielle : 1 sur 2', r.status === 'ok' && r.guest.checked_in_count === 1 && r.guest.remaining === 1);
r = await rpc('scan_ticket', [token1, hs]);
ok('re-scan → partiel avec heure du 1er passage', r.status === 'partial' && r.guest.first_checked_in_at);
r = await rpc('check_in', [token1, hs, 2, null, null]);
ok('impossible de faire entrer 2 de plus', r.status === 'exceeds' && r.guest.checked_in_count === 1);
const cid = '7d3c2a3e-0b7e-4c43-9a55-2f1d7b0e9c11';
r = await rpc('check_in', [token1, hs, 1, cid, null]);
ok('2e personne entre', r.status === 'ok' && r.guest.checked_in_count === 2);
r = await rpc('check_in', [token1, hs, 1, cid, null]);
ok('rejeu hors ligne (même client_id) ignoré', r.status === 'ok' && r.replayed === true && r.guest.checked_in_count === 2);
r = await rpc('scan_ticket', [token1, hs]);
ok('double scan → complet', r.status === 'complete');
r = await rpc('check_in', [token1, hs, 1, null, null]);
ok('validation sur billet complet refusée', r.status === 'exceeds');

// « Deux hôtesses » : 2 validations concurrentes pour une place restante.
// PGlite n'a qu'une connexion ; on vérifie la garantie au niveau de l'UPDATE
// conditionnel (la seconde validation voit la ligne déjà mise à jour).
const [a, b] = await Promise.all([
  rpc('check_in', [tokenSolo, hs, 1, null, null]),
  rpc('check_in', [tokenSolo, hs, 1, null, null]),
]);
ok('deux validations simultanées : une seule acceptée',
  [a.status, b.status].sort().join() === 'exceeds,ok', `${a.status}/${b.status}`);

r = await rpc('search_guests', ['mba', hs]);
ok('recherche par nom', r.length === 1 && r[0].full_name === 'Jean Mba');
r = await rpc('search_guests', ['marie', hs]);
ok('recherche par accompagnant', r.length === 1);
r = await rpc('search_guests', ['1234', hs]);
ok('recherche par téléphone', r.length === 1 && r[0].phone === '+24177123456');
r = await rpc('get_live_stats', [hs]);
ok('compteur en direct', r.reserved === 3 && r.checked_in === 3 && r.guests === 2, JSON.stringify(r));
r = await rpc('hostess_snapshot', [hs]);
ok('liste hors ligne', r.guests.length === 2);

// --- Admin -----------------------------------------------------------------
console.log('\nAdmin');
r = await rpc('admin_overview', [as]);
ok('liste admin avec messages', r.guests.length === 2 && r.guests.some((g) => g.message === 'Félicitations !'));
const jean = r.guests.find((g) => g.full_name === 'Jean Mba');
r = await rpc('admin_update_guest', [as, jean.id, 'Jean Mba', '077123456', 1, null, 2]);
ok('places < entrées refusé', r.status === 'invalid');
r = await rpc('admin_update_guest', [as, jean.id, 'Jean-Pierre Mba', '077123456', 2, null, 0]);
ok('modification invité', r.status === 'ok');
r = await rpc('admin_add_guest', [as, 'Ajout Admin', '062123456', 2, null]);
ok('ajout par admin', r.status === 'ok');
r = await rpc('admin_update_settings', [as, 250, 2, false, null]);
ok('réglages', r.status === 'ok' && (await rpc('get_public_status')).reason === 'closed');
r = await rpc('admin_delete_guest', [as, jean.id]);
ok('suppression', r.status === 'ok' && (await rpc('get_ticket', [token1])) === null);
await rpc('staff_logout', [hs]);
ok('déconnexion', (await rpc('staff_check', [hs])).valid === false);

// --- Limitation --------------------------------------------------------------
console.log('\nAnti-abus');
let last;
for (let i = 0; i < 31; i++) last = await rpc('find_ticket_by_phone', ['066999999'], '9.9.9.9');
ok('31e recherche de billet bloquée', last.status === 'rate_limited');
for (let i = 0; i < 11; i++) last = await rpc('staff_login', ['admin', '000000'], '8.8.8.8');
ok('force brute PIN bloquée', last.status === 'rate_limited');
ok('autre IP non bloquée', (await rpc('staff_login', ['admin', '999999'], '7.7.7.7')).status === 'ok');

console.log(`\n${pass} réussis, ${fail} échoués`);
process.exit(fail ? 1 : 0);
