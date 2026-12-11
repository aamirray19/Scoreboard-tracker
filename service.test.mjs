import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { emptyTournament } from './public/tournament.mjs';
import { hashAdminPassword } from './admin-auth.mjs';
import { sqliteStore } from './storage.mjs';
import * as service from './service.mjs';

const origin = 'http://127.0.0.1:4173';
const password = 'independent-test-password';
const config = { username: 'admin', passwordHash: hashAdminPassword(password) };

async function adminClient(db) {
  const store = sqliteStore(db);
  const login = await service.serve(new Request(origin + '/api/admin/session', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: config.username, password }),
  }), store, {}, config);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  return (path, data) => service.serve(new Request(origin + '/api/tournaments' + path, {
    method: data ? 'PUT' : 'GET', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie },
    body: data && JSON.stringify(data),
  }), store, {}, config);
}

test('each tournament has independent names, teams and revisions', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    service.initializeDatabase(db);
    const request = await adminClient(db);
    const empty = emptyTournament();
    const open = { ...empty, name: 'Football Open', teams: [{ id: 'a', name: 'Team A', colour: 'jade' }] };
    const junior = { ...empty, name: 'Football 8-13', teams: [{ id: 'b', name: 'Team B', colour: 'navy' }] };
    assert.equal((await request('/open', { revision: 0, state: open })).status, 200);
    assert.equal((await request('/junior', { revision: 0, state: junior })).status, 200);
    const updated = { ...junior, rules: { ...junior.rules, win: 4 } };
    assert.equal((await request('/junior', { revision: 1, state: updated })).status, 200);
    assert.equal((await request('/junior', { revision: 1, state: open })).status, 409);
    assert.deepEqual(await (await request('/open')).json(), { admin: true, revision: 1, state: open });
    assert.deepEqual(await (await request('/junior')).json(), { admin: true, revision: 2, state: updated });
    assert.deepEqual(await (await request('')).json(), { tournaments: [
      { id: 'open', name: 'Football Open' }, { id: 'junior', name: 'Football 8-13' },
    ] });
  } finally { db.close(); }
});

test('the single tournament database moves to the default tournament once', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const state = { ...emptyTournament(), name: 'Existing tournament' };
    db.exec('CREATE TABLE tournament (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, state TEXT NOT NULL)');
    db.prepare('INSERT INTO tournament VALUES (1, 7, ?)').run(JSON.stringify(state));
    service.initializeDatabase(db);
    service.initializeDatabase(db);
    const request = await adminClient(db);
    assert.deepEqual(await (await request('/default')).json(), { admin: true, revision: 7, state });
    assert.deepEqual(await (await request('')).json(), { tournaments: [{ id: 'default', name: state.name }] });
  } finally { db.close(); }
});
