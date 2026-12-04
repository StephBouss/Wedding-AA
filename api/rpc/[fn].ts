/**
 * Fonction serverless Vercel : POST /api/rpc/<fonction>
 * Variable d'environnement requise : DATABASE_URL (chaîne de connexion Neon).
 */
import { handleRpc, neonExec, type Exec } from '../_lib/rpc.js';

let exec: Promise<Exec> | null = null;

export async function POST(request: Request): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return json(500, { code: 'config', message: 'DATABASE_URL manquante' });
  exec ??= neonExec(url);

  // JSON obligatoire : un formulaire d'un autre site ne peut pas appeler l'API
  // (le navigateur doit alors demander l'autorisation CORS, qui n'est jamais donnée)
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return json(415, { code: 'unsupported', message: 'JSON attendu' });
  }
  const fn = new URL(request.url).pathname.split('/').pop() ?? '';
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.length > 20_000) return json(413, { code: 'too_large', message: 'Requête trop volumineuse' });
    body = text ? JSON.parse(text) : {};
  } catch {
    return json(400, { code: 'bad_json', message: 'JSON invalide' });
  }

  // IP réelle du client, posée par Vercel (non falsifiable par le client) :
  // sert aux limites anti-abus
  const ip = (
    request.headers.get('x-vercel-forwarded-for') ??
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for') ??
    'unknown'
  )
    .split(',')[0]
    .trim()
    .slice(0, 64);
  const r = await handleRpc(fn, body, ip, await exec);
  return json(r.status, r.body);
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
