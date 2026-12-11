export function createStore(query) {
  const first = async (sql, ...params) => (await query(sql, ...params))[0];
  return {
    async listTournaments() {
      const rows = await query('SELECT id, state FROM tournaments ORDER BY id DESC');
      return rows.map(({ id, state }) => ({ id, name: JSON.parse(state).name }));
    },
    getTournament: id => first('SELECT revision, state FROM tournaments WHERE id = ?', id),
    async writeTournament(id, revision, state) {
      const row = revision === 0
        ? await first('INSERT INTO tournaments (id, revision, state) VALUES (?, 1, ?) ON CONFLICT(id) DO NOTHING RETURNING revision', id, state)
        : await first('UPDATE tournaments SET state = ?, revision = revision + 1 WHERE id = ? AND revision = ? RETURNING revision', state, id, revision);
      return row?.revision;
    },
    getSession: (hash, now) => first('SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires > ?', hash, now),
    async createSession(hash, expires, now) {
      await query('DELETE FROM admin_sessions WHERE expires <= ?', now);
      await query('INSERT INTO admin_sessions (token_hash, expires) VALUES (?, ?)', hash, expires);
    },
    deleteSession: hash => query('DELETE FROM admin_sessions WHERE token_hash = ?', hash),
    async countLoginAttempt(key, now, expires) {
      await query('DELETE FROM admin_attempts WHERE expires <= ?', now);
      const row = await first('INSERT INTO admin_attempts (client, attempts, expires) VALUES (?, 1, ?) ON CONFLICT(client) DO UPDATE SET attempts = admin_attempts.attempts + 1 RETURNING attempts', key, expires);
      return row.attempts;
    },
    clearLoginAttempts: key => query('DELETE FROM admin_attempts WHERE client = ?', key),
  };
}

export const sqliteStore = db => createStore((sql, ...params) => db.prepare(sql).all(...params));
