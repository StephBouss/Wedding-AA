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

  const fn = new URL(request.url).pathname.split('/').pop() ?? '';
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.length > 20_000) return json(413, { code: 'too_large', message: 'Requête trop volumineuse' });
    body = text ? JSON.parse(text) : {};
  } catch {
    return json(400, { code: 'bad_json', message: 'JSON invalide' });
  }

  // Vercel renseigne x-forwarded-for avec l'IP réelle du client
  const ip = (request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
  const r = await handleRpc(fn, body, ip, await exec);
  return json(r.status, r.body);
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
