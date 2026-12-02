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
for (const t of ['guests', 'settings', 'checkins', 'staff_sessions', 'rate_limits', 'invitations']) {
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

// --- Invitations -----------------------------------------------------------
console.log('\nInvitations');
// lien créé directement en base (la fonction admin est testée plus bas)
const invite = async (label = null) =>
  (await admin(`insert into public.invitations (code, label) values (private.random_token(16), $1) returning code`, [label])).rows[0].code;
const inviteJean = await invite('Famille Mba');
ok('code d’invitation URL-safe, 22 caractères', /^[A-Za-z0-9_-]{22}$/.test(inviteJean), inviteJean);
let r = await rpc('get_invitation', [inviteJean]);
ok('lien libre', r.status === 'ok' && !JSON.stringify(r).includes('Mba'), JSON.stringify(r));
r = await rpc('get_invitation', ['lien-bidon']);
ok('lien inconnu', r.status === 'invalid');
r = await rpc('register_guest', ['Sans Lien', '066000010', 1, null, null, null]);
ok('inscription sans lien refusée', r.status === 'invalid_invite', JSON.stringify(r));
r = await rpc('register_guest', ['Faux Lien', '066000011', 1, null, null, null, 'lien-bidon']);
ok('inscription avec un faux lien refusée', r.status === 'invalid_invite');

// --- Inscription -----------------------------------------------------------
console.log('\nInscription');
r = await rpc('register_guest', ['Jean Mba', '077 12 34 56', 2, 'Marie Mba', 'Félicitations !', null, inviteJean]);
ok('inscription valide', r.status === 'ok' && r.token?.length >= 32, JSON.stringify(r));
const token1 = r.token;
ok('jeton URL-safe', /^[A-Za-z0-9_-]+$/.test(token1));
// L'invité ne choisit plus le nombre de places : toujours 1, sans accompagnant
let g1 = (await admin('select party_size, companions from public.guests where token = $1', [token1])).rows[0];
ok('inscription : 1 place imposée (2 demandées)', g1.party_size === 1 && g1.companions === null, JSON.stringify(g1));

// Le lien est consommé : transféré, il ne sert plus à rien
r = await rpc('get_invitation', [inviteJean]);
ok('lien utilisé', r.status === 'used', JSON.stringify(r));
r = await rpc('register_guest', ['Ami De Jean', '066000012', 1, null, null, null, inviteJean]);
ok('lien déjà utilisé : 2e inscription refusée', r.status === 'invite_used', JSON.stringify(r));
ok('lien déjà utilisé : ne révèle aucun billet', !JSON.stringify(r).includes(token1));
const inv1 = (await admin('select i.used_at, g.token from public.invitations i join public.guests g on g.id = i.guest_id where i.code = $1', [inviteJean])).rows[0];
ok('lien rattaché à l’invité inscrit', inv1?.token === token1 && inv1.used_at);

// En attente tant que l'admin n'a pas validé
r = await rpc('get_ticket', [token1]);
ok('billet en attente de validation', r.confirmed === false, JSON.stringify(r));

// … c'est l'administrateur qui passe le billet à 2 places et le valide
await admin('update public.guests set party_size = 2, companions = $2, confirmed_at = now() where token = $1', [token1, 'Marie Mba']); // (fonction admin testée plus bas)

r = await rpc('register_guest', ['Autre Nom', '+241 77 12 34 56', 1, null, null, null, await invite()]);
ok('doublon de téléphone (autre format) refusé', r.status === 'duplicate', JSON.stringify(r));
r = await rpc('register_guest', ['Robot', '066000000', 1, null, null, 'http://spam', await invite()]);
ok('honeypot rempli refusé', r.status === 'invalid');
const inviteDup = await invite();
r = await rpc('register_guest', ['Nouveau Lien', '+241 77 12 34 56', 1, null, null, null, inviteDup]);
ok('doublon : le lien n’est pas consommé', r.status === 'duplicate' && (await rpc('get_invitation', [inviteDup])).status === 'ok');
r = await rpc('register_guest', ['Mauvais Num', '12345', 1, null, null, null, await invite()]);
ok('téléphone invalide refusé', r.status === 'invalid_phone');
r = await rpc('register_guest', ['A', '066000002', 1, null, null, null, await invite()]);
ok('nom trop court refusé', r.status === 'invalid');

// Capacité
await admin(`update public.settings set capacity = 3`); // 2 déjà réservées → reste 1
r = await rpc('register_guest', ['Solo Ok', '066000004', 3, null, null, null, await invite()]);
ok('capacité : la dernière place est accordée (3 demandées → 1)', r.status === 'ok', JSON.stringify(r));
const tokenSolo = r.token;
r = await rpc('register_guest', ['Couple Plein', '066000003', 2, null, null, null, await invite()]);
ok('capacité : complet, inscription refusée', r.status === 'full' && r.remaining === 0, JSON.stringify(r));
r = await rpc('get_public_status');
ok('statut public : complet', r.accepting === false && r.reason === 'full' && r.remaining === 0, JSON.stringify(r));
ok('statut public : aucune donnée personnelle', !JSON.stringify(r).includes('Mba'));
await admin(`update public.settings set capacity = 300`);

// Fermeture / date limite
await admin(`update public.settings set rsvp_open = false`);
r = await rpc('register_guest', ['Ferme Test', '066000005', 1, null, null, null, await invite()]);
ok('inscriptions fermées', r.status === 'closed');
await admin(`update public.settings set rsvp_open = true, rsvp_deadline = now() - interval '1 minute'`);
r = await rpc('register_guest', ['Tard Test', '066000006', 1, null, null, null, await invite()]);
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
// Billet pas encore validé par les mariés : refusé à l'entrée
r = await rpc('scan_ticket', [tokenSolo, hs]);
ok('scan d’un billet en attente', r.status === 'pending' && r.guest.confirmed === false, JSON.stringify(r));
r = await rpc('check_in', [tokenSolo, hs, 1, null, null]);
ok('entrée refusée pour un billet en attente', r.status === 'pending' && r.guest.checked_in_count === 0, JSON.stringify(r));
r = await rpc('hostess_snapshot', [hs]);
ok('liste hors ligne : statut de validation', r.guests.find((g) => g.token === tokenSolo)?.confirmed === false);
await admin('update public.guests set confirmed_at = now() where token = $1', [tokenSolo]);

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
ok('ajout par admin : billet validé d’office', (await rpc('get_ticket', [r.token])).confirmed === true);
ok('liste admin : libellé de l’invitation utilisée',
  (await rpc('admin_overview', [as])).guests.find((g) => g.id === jean.id)?.invitation_label === 'Famille Mba');

// Validation d'une inscription par l'admin
r = await rpc('register_guest', ['Paul Nze', '066000020', 1, null, null, null, await invite()]);
const tokenPaul = r.token;
const paul = (await rpc('admin_overview', [as])).guests.find((g) => g.token === tokenPaul);
ok('nouvelle inscription en attente côté admin', paul && paul.confirmed === false && paul.confirmed_at === null);
r = await rpc('admin_update_guest', [as, paul.id, 'Paul Nze', '066000020', 2, null, 0, '  ', true]);
ok('validation sans table refusée', r.status === 'invalid' && r.field === 'table_number', JSON.stringify(r));
ok('… et le billet reste en attente', (await rpc('get_ticket', [tokenPaul])).confirmed === false);
r = await rpc('admin_update_guest', [as, paul.id, 'Paul Nze', '066000020', 2, null, 0, '3', true]);
let tp = await rpc('get_ticket', [tokenPaul]);
ok('validation avec table et 2 places', r.status === 'ok' && tp.confirmed && tp.table_number === '3' && tp.party_size === 2, JSON.stringify(tp));
ok('billet validé : scan valide', (await rpc('scan_ticket', [tokenPaul, hs])).status === 'valid');
r = await rpc('admin_update_guest', [as, paul.id, 'Paul Nze', '066000020', 2, null, 0, '4']);
ok('modification sans p_confirmed : reste validé', (await rpc('get_ticket', [tokenPaul])).confirmed === true);
r = await rpc('admin_update_guest', [as, paul.id, 'Paul Nze', '066000020', 2, null, 0, '4', false]);
ok('remise en attente', (await rpc('get_ticket', [tokenPaul])).confirmed === false);

// Liens d'invitation
r = await rpc('admin_create_invitation', [as, '  Tante   Marie ']);
ok('création d’un lien', r.status === 'ok' && r.invitation.label === 'Tante Marie' && /^[A-Za-z0-9_-]{22}$/.test(r.invitation.code), JSON.stringify(r));
const invMarie = r.invitation;
ok('nouveau lien utilisable', (await rpc('get_invitation', [invMarie.code])).status === 'ok');
r = await rpc('admin_create_invitation', [as, 'x'.repeat(81)]);
ok('libellé trop long refusé', r.status === 'invalid' && r.field === 'label');
ok('une hôtesse ne peut pas créer de lien', (await throws(() => rpc('admin_create_invitation', [hs, 'X'])))?.includes('unauthorized'));
ok('liens dans la liste admin', (await rpc('admin_overview', [as])).invitations.some((i) => i.id === invMarie.id && !i.used_at));
const usedInv = (await rpc('admin_overview', [as])).invitations.find((i) => i.guest_id === jean.id);
ok('lien utilisé : nom de l’invité', usedInv?.guest_name === 'Jean-Pierre Mba' && usedInv.used_at, JSON.stringify(usedInv));
r = await rpc('admin_delete_invitation', [as, usedInv.id]);
ok('lien utilisé : suppression refusée', r.status === 'used');
r = await rpc('admin_delete_invitation', [as, invMarie.id]);
ok('lien libre révoqué', r.status === 'ok' && (await rpc('get_invitation', [invMarie.code])).status === 'invalid');

// Numéro de table, attribué par l'admin
r = await rpc('admin_update_guest', [as, jean.id, 'Jean-Pierre Mba', '077123456', 2, 'Marie Mba', 0, '  12 ']);
ok('table attribuée', r.status === 'ok');
r = await rpc('get_ticket', [token1]);
ok('table visible sur le billet (espaces retirés)', r.table_number === '12' && r.party_size === 2, JSON.stringify(r));
r = await rpc('admin_overview', [as]);
ok('table dans la liste admin', r.guests.find((g) => g.id === jean.id)?.table_number === '12');
r = await rpc('admin_update_guest', [as, jean.id, 'Jean-Pierre Mba', '077123456', 2, 'Marie Mba', 0, 'x'.repeat(31)]);
ok('table trop longue refusée', r.status === 'invalid' && r.field === 'table_number');
r = await rpc('admin_add_guest', [as, 'Table Honneur', '062123457', 1, null, 'Honneur']);
const tHonneur = (await admin('select table_number from public.guests where phone = $1', ['+24162123457'])).rows[0]?.table_number;
ok('ajout par admin avec table', r.status === 'ok' && tHonneur === 'Honneur', JSON.stringify(r) + tHonneur);
r = await rpc('admin_update_guest', [as, jean.id, 'Jean-Pierre Mba', '077123456', 2, 'Marie Mba', 0, '']);
ok('table retirée (vide → aucune)', (await rpc('get_ticket', [token1])).table_number === null);
r = await rpc('admin_update_guest', [hs, jean.id, 'Jean-Pierre Mba', '077123456', 2, null, 0, '5']).catch((e) => e.message);
ok('une hôtesse ne peut pas attribuer de table', typeof r === 'string' || r?.status !== 'ok', JSON.stringify(r));
r = await rpc('admin_update_settings', [as, 250, 2, false, null]);
ok('réglages', r.status === 'ok' && (await rpc('get_public_status')).reason === 'closed');
r = await rpc('admin_delete_guest', [as, jean.id]);
ok('suppression', r.status === 'ok' && (await rpc('get_ticket', [token1])) === null);
await rpc('staff_logout', [hs]);
ok('déconnexion', (await rpc('staff_check', [hs])).valid === false);

// --- Plan de salle : 10 places par table ---------------------------------------
console.log('\nPlaces par table');
r = await rpc('admin_overview', [as]);
ok('10 places par table par défaut', r.settings.seats_per_table === 10, JSON.stringify(r.settings));
const tel = (i) => `06300${String(i).padStart(4, '0')}`;
const gid = async (i) => (await admin('select id from public.guests where phone = $1', ['+241' + tel(i).slice(1)])).rows[0]?.id;
let okAll = true;
for (let i = 1; i <= 5; i++) okAll &&= (await rpc('admin_add_guest', [as, `Table Sept ${i}`, tel(i), 2, null, '7'])).status === 'ok';
ok('table 7 remplie (5 billets de 2 = 10 places)', okAll);
r = await rpc('admin_add_guest', [as, 'Table Sept 6', tel(6), 1, null, '7']);
ok('11e place refusée', r.status === 'table_full' && r.free === 0 && r.seats === 10, JSON.stringify(r));
ok('invité refusé non créé', !(await gid(6)));
r = await rpc('admin_add_guest', [as, 'Table Sept 6', tel(6), 1, null, 'Table 07']);
ok('« Table 07 » = table 7 (refusé aussi)', r.status === 'table_full', JSON.stringify(r));
for (let i = 7; i <= 10; i++) await rpc('admin_add_guest', [as, `Table Huit ${i}`, tel(i), 2, null, '8']);
await rpc('admin_add_guest', [as, 'Table Huit 11', tel(11), 1, null, '8']); // 9 places prises
r = await rpc('admin_add_guest', [as, 'Table Huit 12', tel(12), 2, null, '8']);
ok("billet de 2 refusé s'il reste 1 place", r.status === 'table_full' && r.free === 1, JSON.stringify(r));
r = await rpc('admin_add_guest', [as, 'Table Huit 12', tel(12), 1, null, '8']);
ok('billet de 1 accepté sur la dernière place', r.status === 'ok', JSON.stringify(r));
const sept1 = await gid(1);
r = await rpc('admin_update_guest', [as, sept1, 'Table Sept Un', tel(1), 2, null, 0, '7']);
ok("modifier un invité d'une table pleine (même table, mêmes places)", r.status === 'ok', JSON.stringify(r));
r = await rpc('admin_update_guest', [as, sept1, 'Table Sept Un', tel(1), 1, null, 0, ' table 7 ']);
ok('réduire ses places reste possible', r.status === 'ok', JSON.stringify(r));
r = await rpc('admin_update_guest', [as, sept1, 'Table Sept Un', tel(1), 2, null, 0, '7']);
ok('remonter à 2 places : la place libérée est reprise', r.status === 'ok', JSON.stringify(r));
const huit = await gid(11);
r = await rpc('admin_update_guest', [as, huit, 'Table Huit 11', tel(11), 1, null, 0, '7']);
ok('déplacer vers une table pleine refusé', r.status === 'table_full', JSON.stringify(r));
r = await rpc('admin_update_guest', [as, huit, 'Table Huit 11', tel(11), 2, null, 0, '8']);
ok('prendre une place de plus sur une table pleine refusé', r.status === 'table_full', JSON.stringify(r));
ok("refus : rien n'a changé", (await admin('select party_size, table_number from public.guests where id = $1', [huit])).rows[0].party_size === 1);
r = await rpc('admin_update_guest', [as, huit, 'Table Huit 11', tel(11), 1, null, 0, '9', true]);
ok('validation sur une table libre', r.status === 'ok', JSON.stringify(r));
for (let i = 13; i <= 17; i++) await rpc('admin_add_guest', [as, `Honneur ${i}`, tel(i), 2, null, 'Honneur']);
// « Honneur » avait déjà 1 invité (test plus haut) : 1 + 4 × 2 = 9 places prises
r = await rpc('admin_add_guest', [as, 'Honneur 18', tel(18), 2, null, 'honneur']);
ok('table nommée : « honneur » = « Honneur »', r.status === 'table_full' && r.free === 1, JSON.stringify(r));
r = await rpc('admin_add_guest', [as, 'Sans table', tel(19), 2, null, null]);
ok('sans table : jamais bloqué', r.status === 'ok', JSON.stringify(r));
ok('fonctions de plan privées', (await throws(() => asAnon(`select private.check_table_room('1', 1, null)`)))?.includes('permission denied'));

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
