import { readFileSync } from 'node:fs';
import { adminConfig, isAdmin, signIn, signOut } from './admin-auth.mjs';
import { publicTournament } from './public-view.mjs';
import { upgradeTournament, validateState } from './public/tournament.mjs';

const maxBody = 1_500_000;
const tournamentPath = /^\/api\/tournaments\/([a-z0-9][a-z0-9-]{0,63})$/;
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'",
};
const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { ...headers, ...extra } });
const error = (message, status) => json({ error: message }, status);
const sameOriginJson = request => request.headers.get('Origin') === new URL(request.url).origin &&
  request.headers.get('Content-Type')?.split(';')[0] === 'application/json';

export function initializeDatabase(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
    const legacy = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'tournament'").get();
    if (legacy) {
      db.exec("INSERT INTO tournaments (id, revision, state) SELECT 'default', revision, state FROM tournament WHERE id = 1 ON CONFLICT(id) DO NOTHING");
      db.exec('DROP TABLE tournament');
    }
    db.exec('COMMIT');
  } catch (cause) {
    db.exec('ROLLBACK');
    throw cause;
  }
}

async function readChanges(request, limit = maxBody) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

async function sessionApi(request, store, config) {
  if (request.method === 'GET') return json({ admin: await isAdmin(request, store, config) });
  if (!['POST', 'DELETE'].includes(request.method)) return error('Method not allowed.', 405);
  if (!sameOriginJson(request)) return error('This request must come from the tournament app.', 403);
  if (request.method === 'DELETE') {
    return json({ admin: false }, 200, { 'Set-Cookie': await signOut(request, store, config) });
  }
  const login = await signIn(request, store, config, await readChanges(request, 4096));
  if (login.error) return error(login.error, login.status);
  return json({ admin: true }, 200, { 'Set-Cookie': login.cookie });
}

async function tournamentApi(request, store, id, config) {
  if (request.method === 'GET') {
    const admin = await isAdmin(request, store, config);
    const row = await store.getTournament(id);
    if (row) {
      const state = upgradeTournament(JSON.parse(row.state));
      return json(admin ? { admin, revision: row.revision, state } : { admin, state: publicTournament(state) });
    }
    if (id === 'default') return json({ admin, ...(admin && { revision: 0 }), state: null });
    return error('Tournament not found.', 404);
  }
  if (request.method !== 'PUT') return error('Method not allowed.', 405);
  if (!sameOriginJson(request)) return error('This request must come from the tournament app.', 403);
  if (!await isAdmin(request, store, config)) return error('Sign in as an admin to save changes.', 401);
  const change = await readChanges(request);
  if (!change || !Number.isSafeInteger(change.revision) || change.revision < 0) return error('The update is invalid or too large.', 400);
  const validation = validateState(change.state);
  if (validation) return error(validation, 400);
  const serialized = JSON.stringify(upgradeTournament(change.state));
  const revision = await store.writeTournament(id, change.revision, serialized);
  if (revision === undefined) return error('This tournament changed in another window. Reload to get the latest version.', 409);
  return json({ revision });
}

export async function serve(request, store, assets, config = adminConfig()) {
  const path = new URL(request.url).pathname;
  const match = tournamentPath.exec(path);
  if (path === '/api/tournaments' || path === '/api/admin/session' || match) {
    try {
      if (path === '/api/admin/session') return await sessionApi(request, store, config);
      if (match) return await tournamentApi(request, store, match[1], config);
      if (request.method !== 'GET') return error('Method not allowed.', 405);
      return json({ tournaments: await store.listTournaments() });
    } catch (cause) {
      console.error('Tournament request failed', cause.name, cause.code ?? '');
      return error('Tournament storage is temporarily unavailable.', 503);
    }
  }
  if (!['GET', 'HEAD'].includes(request.method)) return error('Method not allowed.', 405);
  if (!Object.hasOwn(assets, path)) return error('Page not found.', 404);
  const [type, body] = assets[path];
  return new Response(request.method === 'HEAD' ? null : body, { headers: { ...headers, 'Content-Type': type } });
}
