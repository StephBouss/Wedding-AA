// Base de DÉMO en mémoire (PGlite) pour développer sans toucher à Neon.
// Utilisée par `npm run dev` quand DATABASE_URL n'est pas définie, ou avec
// `npm run dev:demo`. PIN de test : admin 999999, Hôtesse 1 111111, Hôtesse 2 222222.
// Les données sont perdues à l'arrêt du serveur.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

export async function createDemoExec({ seed = true } = {}) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  for (const f of readdirSync('db/migrations').sort()) await db.exec(readFileSync(join('db/migrations', f), 'utf8'));
  await db.exec(readFileSync('db/set-pins.sql', 'utf8').replace('CHANGEZ-MOI-ADMIN', '999999'));
  // deux hôtesses de démo avec leur propre code ; scanner ouvert (pas de fenêtre jour J en démo)
  await db.exec(`
    update public.settings set scanner_access = 'open';
    update public.hostesses set name = 'Sandrine', pin_hash = extensions.crypt('111111', extensions.gen_salt('bf', 8)), pin_set_at = now() where id = 1;
    -- Hôtesse 2 : code provisoire, elle choisit le sien à la 1re connexion
    update public.hostesses set pin_hash = extensions.crypt('222222', extensions.gen_salt('bf', 8)), pin_set_at = now(), pin_temporary = true where id = 2;
  `);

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
    // 4 billets validés avec une table, les 2 derniers en attente de validation
    await db.exec(`
      update public.guests g set confirmed_at = now(), table_number = t.n
        from (values ('Jean Mba', '1'), ('Marie Nzé', '1'), ('Paul Ondo', '2'), ('Sylvie Obame', 'Honneur')) t(name, n)
       where g.full_name = t.name;
      -- liens d'invitation de démo : /i/demo-lien-libre (libre) et un lien déjà utilisé
      insert into public.invitations (code, label) values ('demo-lien-libre', 'Invité démo');
      insert into public.invitations (code, label, used_at, guest_id)
        select 'demo-lien-utilise', 'Clarisse', now(), id from public.guests where full_name = 'Clarisse Moussavou';
    `);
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
