// Définit (ou change) les codes PIN, hachés avec bcrypt (pgcrypto) dans la base.
//   npm run db:pins -- <PIN_HOTESSES> <PIN_ADMIN>
//   npm run db:pins -- --hostess 123456      (seulement les hôtesses)
//   npm run db:pins -- --admin 654321        (seulement l'admin)
// Changer un PIN déconnecte les appareils connectés avec ce rôle.
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquante (fichier .env.local).');
  process.exit(1);
}

const a = process.argv.slice(2);
let hostess = null;
let admin = null;
if (a[0] === '--hostess') hostess = a[1];
else if (a[0] === '--admin') admin = a[1];
else [hostess, admin] = a;

const valid = (p) => typeof p === 'string' && /^\d{6,12}$/.test(p);
if ((hostess !== null && !valid(hostess)) || (admin !== null && !valid(admin)) || (hostess === null && admin === null)) {
  console.error('Usage : npm run db:pins -- <PIN_HOTESSES> <PIN_ADMIN>   (6 à 12 chiffres chacun)');
  process.exit(1);
}
if (hostess && admin && hostess === admin) {
  console.error('Les deux PIN doivent être différents.');
  process.exit(1);
}

const sql = neon(url);
if (hostess) {
  await sql`update public.settings set hostess_pin_hash = extensions.crypt(${hostess}, extensions.gen_salt('bf', 10)), updated_at = now() where id = 1`;
  await sql`delete from public.staff_sessions where role = 'hostess'`;
  console.log('PIN hôtesses enregistré.');
}
if (admin) {
  await sql`update public.settings set admin_pin_hash = extensions.crypt(${admin}, extensions.gen_salt('bf', 10)), updated_at = now() where id = 1`;
  await sql`delete from public.staff_sessions where role = 'admin'`;
  console.log('PIN admin enregistré.');
}
