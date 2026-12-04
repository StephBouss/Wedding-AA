// Définit (ou change) le code PIN des mariés, haché avec bcrypt (pgcrypto).
//   npm run db:pins -- <PIN_ADMIN>
// Changer le PIN déconnecte les appareils des mariés.
// Les hôtesses ont chacune leur code, généré dans l'espace des mariés
// (onglet « Hôtesses »).
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquante (fichier .env.local).');
  process.exit(1);
}

const a = process.argv.slice(2).filter((x) => x !== '--admin');
const admin = a[0];
if (typeof admin !== 'string' || !/^\d{6,12}$/.test(admin) || a.length > 1) {
  console.error('Usage : npm run db:pins -- <PIN_ADMIN>   (6 à 12 chiffres)');
  console.error('Les codes des hôtesses se génèrent dans l’espace des mariés, onglet « Hôtesses ».');
  process.exit(1);
}

const sql = neon(url);
await sql`update public.settings set admin_pin_hash = extensions.crypt(${admin}, extensions.gen_salt('bf', 10)), updated_at = now() where id = 1`;
await sql`delete from public.staff_sessions where role = 'admin'`;
console.log('PIN admin enregistré.');
