// Applique les migrations SQL (db/migrations) sur la base Neon.
//   npm run db:migrate
// Lit DATABASE_URL dans .env.local. Chaque fichier n'est appliqué qu'une
// fois (suivi dans la table public._migrations), dans une transaction.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquante (fichier .env.local).');
  process.exit(1);
}

const pool = new Pool({ connectionString: url });
const client = await pool.connect();
try {
  await client.query(`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`);
  await client.query(`alter table public._migrations enable row level security`);
  await client.query(`revoke all on public._migrations from public`);
  const done = new Set((await client.query('select name from public._migrations')).rows.map((r) => r.name));

  for (const f of readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) {
      console.log(`= ${f} (déjà appliquée)`);
      continue;
    }
    process.stdout.write(`→ ${f} … `);
    await client.query('begin');
    try {
      await client.query(readFileSync(join('db/migrations', f), 'utf8'));
      await client.query('insert into public._migrations(name) values ($1)', [f]);
      await client.query('commit');
      console.log('ok');
    } catch (e) {
      await client.query('rollback');
      console.log('ÉCHEC');
      throw e;
    }
  }
  console.log('Migrations terminées.');
} finally {
  client.release();
  await pool.end();
}
