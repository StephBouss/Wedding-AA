// Base de DÉMO en mémoire (PGlite) pour développer sans toucher à Neon.
// Utilisée par `npm run dev` quand DATABASE_URL n'est pas définie, ou avec
// `npm run dev:demo`. PIN de test : hôtesses 111111, admin 999999.
// Les données sont perdues à l'arrêt du serveur.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

export async function createDemoExec({ seed = true } = {}) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  for (const f of readdirSync('db/migrations').sort()) await db.exec(readFileSync(join('db/migrations', f), 'utf8'));
  await db.exec(readFileSync('db/set-pins.sql', 'utf8').replace('CHANGEZ-MOI-HOTESSES', '111111').replace('CHANGEZ-MOI-ADMIN', '999999'));

  if (seed) {
    const names = ['Jean Mba', 'Marie Nzé', 'Paul Ondo', 'Sylvie Obame', 'Hervé Ndong', 'Clarisse Moussavou'];
    for (const [i, n] of names.entries()) {
      await db.query(`select private.insert_guest($1, $2, $3, $4, $5, false)`, [
        n,
        `0770000${10 + i}`,
        (i % 2) + 1,
        i % 2 ? 'Conjoint(e)' : null,
        i % 3 ? null : 'Tous nos vœux de bonheur !',
      ]);
    }
  }

  // PGlite n'a qu'une connexion : on sérialise les appels
  let chain = Promise.resolve();
  return (query, params, headersJson) => {
    const run = () =>
      db.transaction(async (tx) => {
        await tx.query(`select set_config('request.headers', $1, true)`, [headersJson]);
        const r = await tx.query(query, params);
        return r.rows[0]?.r ?? null;
      });
    const p = chain.then(run, run);
    chain = p.then(
      () => {},
      () => {},
    );
    return p;
  };
}
