import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // URL publique : VITE_SITE_URL, sinon l'URL de production fournie par Vercel
  const siteUrl = (
    env.VITE_SITE_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  ).replace(/\/$/, '');

  // Balises Open Graph (aperçu WhatsApp) : les URL doivent être absolues
  const siteUrlHtml: Plugin = {
    name: 'site-url-html',
    transformIndexHtml: (html) => html.replace(/%SITE_URL%/g, siteUrl),
  };

  return {
    plugins: [react(), siteUrlHtml, devApi(env, mode)],
    define: { __SITE_URL__: JSON.stringify(siteUrl) },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: { host: true },
  };
});

/**
 * En développement, sert /api/rpc/* comme le fera Vercel en production :
 *  - avec DATABASE_URL (Neon) si elle est définie (sauf `npm run dev:demo`) ;
 *  - sinon avec une base de démonstration en mémoire (PGlite).
 */
function devApi(env: Record<string, string>, mode: string): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      type Exec = import('./api/_lib/rpc').Exec;
      let exec: Promise<Exec> | null = null;
      const useNeon = Boolean(env.DATABASE_URL) && mode !== 'demo';

      server.middlewares.use('/api/rpc', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end();
        }
        // même règle qu'en production (api/rpc/[fn].ts) : JSON obligatoire
        if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
          res.statusCode = 415;
          return res.end(JSON.stringify({ code: 'unsupported', message: 'JSON attendu' }));
        }
        const mod = (await server.ssrLoadModule('/api/_lib/rpc.ts')) as typeof import('./api/_lib/rpc');
        exec ??= useNeon
          ? mod.neonExec(env.DATABASE_URL)
          : import('./scripts/dev-db.mjs').then((m) => m.createDemoExec());
        let raw = '';
        for await (const chunk of req) raw += chunk;
        let body: unknown = {};
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          /* corps invalide → arguments vides */
        }
        const latency = Number(env.LATENCY || 0); // simulateur de réseau lent
        if (latency) await new Promise((r) => setTimeout(r, latency));
        const fn = (req.url ?? '').replace(/^\//, '').split('?')[0];
        const r = await mod.handleRpc(fn, body, req.socket.remoteAddress ?? 'local', await exec);
        res.statusCode = r.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(r.body));
      });

      server.httpServer?.once('listening', () =>
        console.log(useNeon ? '  ➜  API : base Neon (DATABASE_URL)' : '  ➜  API : base de DÉMO en mémoire (PIN hôtesses 111111, admin 999999)'),
      );
    },
  };
}
