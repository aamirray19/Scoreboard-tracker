import { Pool } from 'pg';
import { createStore } from './storage.mjs';

export function connectPostgres(connectionString) {
  if (!connectionString) throw new Error('Configure DATABASE_URL before connecting to Postgres.');
  const ca = process.env.DATABASE_SSL_CA;
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    ...(ca && { ssl: { ca } }),
  });
  pool.on('error', error => console.error('Idle Postgres connection failed', error.code ?? error.name));

  const store = createStore(async (query, ...params) => {
    let index = 0;
    const result = await pool.query(query.replaceAll('?', () => '$' + ++index), params);
    return result.rows;
  });
  return { pool, store };
}
