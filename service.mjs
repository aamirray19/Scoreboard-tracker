import { validateState } from './public/tournament.mjs';

const maxBody = 1_500_000;
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; object-src 'none'",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
const error = (message, status) => json({ error: message }, status);

async function readChanges(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBody) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

async function tournamentApi(request, db) {
  if (request.method === 'GET') {
    const row = await db.prepare('SELECT revision, state FROM tournament WHERE id = 1').first();
    return json(row ? { revision: row.revision, state: JSON.parse(row.state) } : { revision: 0, state: null });
  }
  if (request.method !== 'PUT') return error('Method not allowed.', 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return error('This request must come from the tournament app.', 403);
  }
  const change = await readChanges(request);
  if (!change || !Number.isSafeInteger(change.revision) || change.revision < 0) return error('The update is invalid or too large.', 400);
  const validation = validateState(change.state);
  if (validation) return error(validation, 400);
  const serialized = JSON.stringify(change.state);
  const statement = change.revision === 0
    ? db.prepare('INSERT INTO tournament (id, revision, state) VALUES (1, 1, ?) ON CONFLICT(id) DO NOTHING').bind(serialized)
    : db.prepare('UPDATE tournament SET state = ?, revision = revision + 1 WHERE id = 1 AND revision = ?').bind(serialized, change.revision);
  const result = await statement.run();
  if (result.meta.changes !== 1) return error('This tournament changed in another window. Reload to get the latest version.', 409);
  return json({ revision: change.revision + 1 });
}

export function serve(assets, { local = false } = {}) {
  return {
    async fetch(request, env) {
      const path = new URL(request.url).pathname;
      if (!local && !request.headers.get('oai-authenticated-user-id')) {
        if (path === '/') return Response.redirect(new URL('/signin-with-chatgpt?return_to=%2F', request.url), 302);
        return error('Sign in to access this private tournament.', 401);
      }
      if (path === '/api/tournament') {
        try { return await tournamentApi(request, env.DB); }
        catch (cause) {
          console.error('Tournament storage failed', cause);
          return error('Tournament storage is temporarily unavailable.', 503);
        }
      }
      if (!['GET', 'HEAD'].includes(request.method)) return error('Method not allowed.', 405);
      if (!Object.hasOwn(assets, path)) return error('Page not found.', 404);
      const [type, body] = assets[path];
      return new Response(request.method === 'HEAD' ? null : body, { headers: { ...headers, 'Content-Type': type } });
    },
  };
}
