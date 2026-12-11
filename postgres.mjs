import { neon } from '@neondatabase/serverless';
import { createStore } from './storage.mjs';

export function connectPostgres(connectionString) {
  if (!connectionString) throw new Error('Configure DATABASE_URL before connecting to Postgres.');
  const sql = neon(connectionString);
  const store = createStore((query, ...params) => {
    let index = 0;
    return sql.query(query.replaceAll('?', () => '$' + ++index), params);
  });
  return { sql, store };
}
