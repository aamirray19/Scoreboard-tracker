import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { emptyTournament, importRoster } from './public/tournament.mjs';
import { initializeDatabase, serve } from './service.mjs';
import { sqliteStore } from './storage.mjs';
import { hashAdminPassword } from './admin-auth.mjs';

const origin = 'https://cpl.test';
const password = 'a-test-password-only';
const config = { username: 'admin', passwordHash: hashAdminPassword(password) };

test('public viewers receive approved tournament details and edits require an admin session', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    initializeDatabase(db);
    const store = sqliteStore(db);
    const call = (path, { method = 'GET', body, cookie, from = origin } = {}) => serve(new Request(origin + path, {
      method, body: body && JSON.stringify(body), headers: {
        Origin: from, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }),
      },
    }), store, {}, config);
    const endpoint = '/api/tournaments/junior';
    const initial = importRoster({ ...emptyTournament(), name: 'Football 8-13' }, [
      { team: 'Team A', name: 'Award Player', number: '1' },
      { team: 'Team B', name: 'Unplayed Roster Member', number: '2' },
    ]);
    const [home, away] = initial.teams;
    const [scorer, other] = initial.players;
    initial.fixtures.push({
      id: 'm1', home: home.id, away: away.id, kickoff: '2026-12-12T09:00', duration: 20,
      report: { homeGoals: 1, awayGoals: 0, players: { [scorer.id]: { goals: 1 } } },
      draft: { homeGoals: 3, awayGoals: 0, players: { [other.id]: { yellowCards: 2 } } }, history: [],
    });
    await store.writeTournament('junior', 0, JSON.stringify(initial));
    const visitor = await (await call(endpoint)).json();
    assert.equal(visitor.admin, false);
    assert.equal(visitor.state.publicAwards.attack[0].name, 'Award Player');
    assert.deepEqual(visitor.state.fixtures[0].report, { homeGoals: 1, awayGoals: 0 });
    assert.equal('draft' in visitor.state.fixtures[0], false);
    assert.equal('players' in visitor.state, false);
    assert.equal('rules' in visitor.state, false);
    assert.equal(JSON.stringify(visitor).includes('Unplayed Roster Member'), false);
    assert.equal((await call(endpoint, { method: 'PUT', body: { revision: 1, state: initial } })).status, 401);
    assert.equal((await call('/api/admin/session', { method: 'POST', body: { username: 'admin', password: 'invalid' } })).status, 401);
    const login = await call('/api/admin/session', { method: 'POST', body: { username: 'admin', password } });
    assert.equal(login.status, 200);
    const header = login.headers.get('set-cookie');
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.match(header, new RegExp(attribute));
    const cookie = header.split(';')[0];
    const admin = await (await call(endpoint, { cookie })).json();
    assert.equal(admin.admin, true);
    assert.deepEqual(admin.state, initial);
    assert.equal((await call(endpoint, { method: 'PUT', body: { revision: 1, state: initial }, cookie, from: 'https://other.test' })).status, 403);
    assert.equal((await call(endpoint, { method: 'PUT', body: { revision: 1, state: initial }, cookie })).status, 200);
    assert.equal((await call('/api/admin/session', { method: 'DELETE', body: {}, cookie })).status, 200);
    assert.equal((await call(endpoint, { method: 'PUT', body: { revision: 2, state: initial }, cookie })).status, 401);
  } finally { db.close(); }
});
