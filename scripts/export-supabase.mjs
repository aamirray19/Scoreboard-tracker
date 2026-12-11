import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { upgradeTournament, validateState } from '../public/tournament.mjs';

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const local = new DatabaseSync(new URL('../touchline.sqlite', import.meta.url), { readOnly: true });

try {
  const rows = local.prepare('SELECT id, revision, state FROM tournaments ORDER BY id').all();
  if (!rows.length) throw new Error('The local database has no tournaments to export.');

  const values = rows.map(({ id, revision, state }) => {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || !Number.isSafeInteger(revision) || revision < 1 || revision > 2_147_483_647) {
      throw new Error('Invalid tournament ID or revision.');
    }
    const tournament = upgradeTournament(JSON.parse(state));
    const issue = validateState(tournament);
    if (issue) throw new Error(id + ': ' + issue);
    return `  (${quote(id)}, ${revision}, ${quote(JSON.stringify(tournament))})`;
  });

  const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').trim();
  const sql = `-- CPL tournament import for the Supabase SQL Editor.
BEGIN;
SET LOCAL search_path TO public;
SET LOCAL standard_conforming_strings TO on;

${schema}

ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tournaments, admin_sessions, admin_attempts FROM PUBLIC, anon, authenticated;

INSERT INTO tournaments (id, revision, state) VALUES
${values.join(',\n')}
ON CONFLICT (id) DO NOTHING;
COMMIT;

SELECT id, revision, state::jsonb ->> 'name' AS name,
  jsonb_array_length(state::jsonb -> 'teams') AS teams,
  jsonb_array_length(state::jsonb -> 'players') AS players,
  jsonb_array_length(state::jsonb -> 'fixtures') AS fixtures
FROM public.tournaments ORDER BY id;
`;

  writeFileSync(new URL('../supabase-import.sql', import.meta.url), sql, 'utf8');
  console.log(`Exported ${rows.length} tournaments to supabase-import.sql.`);
} finally {
  local.close();
}
