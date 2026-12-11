import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { connectPostgres } from '../postgres.mjs';
import { upgradeTournament, validateState } from '../public/tournament.mjs';

let local;
try {
  const { sql } = connectPostgres(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  local = new DatabaseSync(new URL('../touchline.sqlite', import.meta.url), { readOnly: true });
  const rows = local.prepare('SELECT id, revision, state FROM tournaments').all();
  if (!rows.length) throw new Error('The local database has no tournaments.');
  const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split(';').map(text => text.trim()).filter(Boolean);
  const datasets = rows.map(({ id, revision, state }) => {
    const tournament = upgradeTournament(JSON.parse(state));
    const issue = validateState(tournament);
    if (issue) throw new Error(issue);
    return [id, revision, JSON.stringify(tournament)];
  });
  const results = await sql.transaction([
    ...schema.map(statement => sql.query(statement, [])),
    ...datasets.map(params => sql.query('INSERT INTO tournaments (id, revision, state) VALUES ($1, $2, $3) ON CONFLICT(id) DO NOTHING RETURNING id', params)),
  ]);
  const inserted = results.slice(schema.length).reduce((sum, rows) => sum + rows.length, 0);
  console.log('Seeded ' + inserted + ' tournaments. Existing hosted tournament records were preserved.');
} catch {
  console.error('Seeding failed. Check the Neon connection and make sure the local CPL database is available.');
  process.exitCode = 1;
} finally { local?.close(); }
