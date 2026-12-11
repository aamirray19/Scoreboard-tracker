export const colours = ['jade', 'navy', 'violet', 'coral', 'amber', 'teal'];
export const statLabels = {
  goals: 'Goals', defense: 'Defense', saves: 'Saves',
  assists: 'Assists', yellowCards: 'Yellow Cards', redCards: 'Red Cards',
};
export const maxStatCount = 9999;
export const categories = {
  attack: { name: 'Top Scorer', fields: ['goals'] },
  defence: { name: 'Best Defender', fields: ['defense'] },
  keeper: { name: 'Best Goalkeeper', fields: ['saves'] },
};
export const defaultRules = Object.freeze({ win: 3, draw: 1, loss: 0, goals: 5, defense: 1, saves: 1 });
const tournamentVersion = 2;
export const identifier = () => crypto.randomUUID();
export const normal = value => value.trim().toLowerCase();
export const whole = (value, max = 999) => Number.isInteger(value) && value >= 0 && value <= max;
const validText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function emptyTournament() {
  return { version: tournamentVersion, name: 'CPL', sample: false, rules: { ...defaultRules }, teams: [], players: [], fixtures: [] };
}

function upgradeReport(report) {
  if (!report) return report;
  const combinedFields = {
    goals: ['goals'],
    defense: ['tackles', 'interceptions', 'blocks'],
    saves: ['saves', 'penaltySaves'],
  };
  const players = Object.fromEntries(Object.entries(report.players).map(([id, stats]) => {
    const merged = {};
    for (const [key, fields] of Object.entries(combinedFields)) {
      const counts = fields.map(field => stats[field]).filter(count => count != null);
      if (counts.length) merged[key] = counts.reduce((total, count) => total + count, 0);
    }
    return [id, merged];
  }));
  return { ...report, players };
}

export function upgradeTournament(state) {
  const legacyStats = state?.version === 1;
  if (!legacyStats && !state?.fixtures?.some(match => Object.hasOwn(match, 'pitch'))) return state;
  const fixtures = state.fixtures.map(({ pitch, ...match }) => legacyStats ? {
    ...match,
    report: upgradeReport(match.report),
    draft: upgradeReport(match.draft),
    history: match.history.map(entry => ({ ...entry, report: upgradeReport(entry.report) })),
  } : match);
  if (!legacyStats) return { ...state, fixtures };
  const { win, draw, loss, goals, tackles, saves } = state.rules;
  return {
    ...state,
    version: tournamentVersion,
    rules: { win, draw, loss, goals, defense: tackles, saves },
    fixtures,
  };
}

function splitCsv(input) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  const endField = () => { row.push(field.trim()); field = ''; closed = false; };
  for (let i = 0; i < input.length; i++) {
    const mark = input[i];
    if (quoted) {
      if (mark !== '"') { field += mark; continue; }
      if (input[i + 1] === '"') { field += '"'; i++; continue; }
      quoted = false;
      closed = true;
    } else if (mark === '"') {
      if (field.trim() || closed) throw new Error('Unexpected quote in CSV.');
      field = '';
      quoted = true;
    } else if (mark === ',') {
      endField();
    } else if (mark === '\n' || mark === '\r') {
      if (mark === '\r' && input[i + 1] === '\n') i++;
      endField();
      rows.push(row);
      row = [];
    } else if (!closed) {
      field += mark;
    } else if (mark.trim()) {
      throw new Error('Unexpected text after a quoted CSV field.');
    }
  }
  if (quoted) throw new Error('One CSV field has an unclosed quote.');
  endField();
  rows.push(row);
  return rows;
}

export function readRoster(input) {
  if (input.length > 300_000) return { rows: [], errors: ['Choose a CSV smaller than 300 KB.'] };
  try {
    const lines = splitCsv(input.replace(/^\uFEFF/, ''));
    const headers = lines.shift().map(name => normal(name).replaceAll(/[_-]/g, ' ').replaceAll(/\s+/g, ' '));
    const teamIndex = headers.findIndex(name => ['team', 'team name'].includes(name));
    const nameIndex = headers.findIndex(name => ['player', 'player name', 'name'].includes(name));
    const numberIndex = headers.findIndex(name => ['number', 'shirt number', 'jersey number'].includes(name));
    if (teamIndex < 0 || nameIndex < 0) return { rows: [], errors: ['Use team and player column headers. The number column is optional.'] };
    const rows = [], errors = [];
    for (const [index, line] of lines.entries()) {
      if (!line.some(Boolean)) continue;
      const team = line[teamIndex] ?? '', name = line[nameIndex] ?? '', number = line[numberIndex] ?? '';
      if (!validText(team, 70) || !validText(name, 80)) errors.push('Row ' + (index + 2) + ' needs a valid team and player name.');
      else if (number && !/^\d{1,3}$/.test(number)) errors.push('Row ' + (index + 2) + ' needs a shirt number from 0 to 999.');
      else rows.push({ team, name, number: number ? String(Number(number)) : '' });
    }
    if (!rows.length && !errors.length) errors.push('Add at least one player to the spreadsheet.');
    return { rows, errors };
  } catch (error) {
    return { rows: [], errors: [error.message] };
  }
}

export function importRoster(state, rows) {
  const next = structuredClone(state);
  const teamsByName = new Map(next.teams.map(team => [normal(team.name), team]));
  const playerKey = (teamId, name, number) => JSON.stringify([teamId, normal(name), number]);
  const existing = new Set(next.players.map(player => playerKey(player.teamId, player.name, player.number)));
  for (const row of rows) {
    let team = teamsByName.get(normal(row.team));
    if (!team) {
      team = { id: identifier(), name: row.team, colour: colours[next.teams.length % colours.length] };
      next.teams.push(team);
      teamsByName.set(normal(row.team), team);
    }
    const key = playerKey(team.id, row.name, row.number);
    if (existing.has(key)) continue;
    next.players.push({ id: identifier(), teamId: team.id, name: row.name, number: row.number });
    existing.add(key);
  }
  return next;
}

export const fixtureReady = match => Boolean(match.home && match.away);

export function fixtureConflict(candidate, fixtures) {
  const kickoff = value => Date.parse(value + ':00Z');
  const start = kickoff(candidate.kickoff);
  const end = start + candidate.duration * 60_000;
  for (const match of fixtures) {
    if (match.id === candidate.id) continue;
    const otherStart = kickoff(match.kickoff);
    if (start >= otherStart + match.duration * 60_000 || otherStart >= end) continue;
    if ([match.home, match.away].some(id => id && (id === candidate.home || id === candidate.away))) return 'A team already has an overlapping fixture.';
  }
  return '';
}

export function standings(state, group) {
  const clubs = group === undefined ? state.teams : state.teams.filter(team => (team.group ?? null) === group);
  const table = new Map(clubs.map(team => [team.id, { ...team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }]));
  for (const match of state.fixtures) {
    if (!match.report || match.knockout || !table.has(match.home) || !table.has(match.away)) continue;
    const { homeGoals, awayGoals } = match.report;
    for (const [id, scored, conceded] of [[match.home, homeGoals, awayGoals], [match.away, awayGoals, homeGoals]]) {
      const row = table.get(id);
      row.played++;
      row.gf += scored;
      row.ga += conceded;
      if (scored > conceded) { row.won++; row.points += state.rules.win; }
      else if (scored < conceded) { row.lost++; row.points += state.rules.loss; }
      else { row.drawn++; row.points += state.rules.draw; }
    }
  }
  let previous;
  return Array.from(table.values(), row => ({ ...row, gd: row.gf - row.ga }))
    .sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name))
    .map((row, index) => {
      row.rank = previous && ['points', 'gd', 'gf'].every(key => previous[key] === row[key]) ? previous.rank : index + 1;
      previous = row;
      return row;
    });
}

export function leaderboard(state, category) {
  const fields = categories[category].fields;
  const rows = new Map(state.players.map(player => [player.id, {
    ...player, appearances: 0, counts: Object.fromEntries(fields.map(key => [key, 0])),
    tracked: Object.fromEntries(fields.map(key => [key, 0])), points: 0,
  }]));
  for (const match of state.fixtures) {
    for (const [id, stats] of Object.entries(match.report?.players ?? {})) {
      const row = rows.get(id);
      row.appearances++;
      for (const key of fields) {
        if (stats[key] == null) continue;
        row.tracked[key]++;
        row.counts[key] += stats[key];
        row.points += stats[key] * state.rules[key];
      }
    }
  }
  let previous;
  return [...rows.values()]
    .filter(row => row.appearances && (category === 'defence' || fields.some(key => row.counts[key] > 0)))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
    .map((row, index) => {
      row.rank = previous?.points === row.points ? previous.rank : index + 1;
      previous = row;
      return row;
    });
}

export function validateReport(report, fixture, state, complete) {
  if (!fixtureReady(fixture)) return 'Set both teams before recording a report.';
  if (!record(report) || !record(report.players)) return 'The report is invalid.';
  for (const key of ['homeGoals', 'awayGoals']) {
    if (!(report[key] === null && !complete) && !whole(report[key], 99)) return 'Enter a final score from 0 to 99 for each team.';
  }
  const playersById = new Map(state.players.map(player => [player.id, player]));
  const goals = new Map([[fixture.home, 0], [fixture.away, 0]]);
  for (const [id, stats] of Object.entries(report.players)) {
    const player = playersById.get(id);
    if (!player || !goals.has(player.teamId) || !record(stats)) return 'The report includes a player outside these squads.';
    if (Object.entries(stats).some(([key, value]) => !Object.hasOwn(statLabels, key) || !whole(value, maxStatCount))) return 'Enter whole numbers from 0 to ' + maxStatCount + ' for player stats.';
    goals.set(player.teamId, goals.get(player.teamId) + (stats.goals ?? 0));
  }
  if (complete && (goals.get(fixture.home) > report.homeGoals || goals.get(fixture.away) > report.awayGoals)) {
    return 'Recorded player goals exceed the final score for one of the teams.';
  }
  return '';
}

export function validateState(state) {
  if (!record(state) || !validText(state.name, 80) || typeof state.sample !== 'boolean') return 'The tournament details are invalid.';
  if (state.version !== tournamentVersion) return 'Reload CPL to use the current scoring rules.';
  if (!record(state.rules) || Object.keys(defaultRules).some(key => !Number.isInteger(state.rules[key]) || Math.abs(state.rules[key]) > 100)) return 'Point values must be whole numbers from −100 to 100.';
  if (!Array.isArray(state.teams) || !Array.isArray(state.players) || !Array.isArray(state.fixtures)) return 'The tournament records are invalid.';
  const teams = new Set(), names = new Set(), players = new Set(), fixtures = new Set();
  for (const team of state.teams) {
    if (!record(team) || !validId(team.id) || teams.has(team.id) || !validText(team.name, 70) || names.has(normal(team.name)) || !colours.includes(team.colour)) return 'The team records contain an invalid or duplicate team.';
    if (team.group != null && (typeof team.group !== 'string' || !/^[A-Z]$/.test(team.group))) return 'The team records contain an invalid group.';
    teams.add(team.id);
    names.add(normal(team.name));
  }
  for (const player of state.players) {
    if (!record(player) || !validId(player.id) || players.has(player.id) || !teams.has(player.teamId) || !validText(player.name, 80) || typeof player.number !== 'string' || !/^\d{0,3}$/.test(player.number)) return 'The player records contain an invalid player.';
    players.add(player.id);
  }
  for (const match of state.fixtures) {
    if (!record(match) || !validId(match.id) || fixtures.has(match.id) || !whole(match.duration, 600) || match.duration < 1 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(match.kickoff) || !Number.isFinite(Date.parse(match.kickoff + ':00Z')) || !Array.isArray(match.history)) return 'The fixture records contain an invalid fixture.';
    if (match.knockout !== undefined && (!record(match.knockout) || !['label', 'homeFrom', 'awayFrom'].every(key => validText(match.knockout[key], 80)))) return 'The knockout slot details are invalid.';
    const validSide = id => teams.has(id) || (match.knockout && id === null);
    if (!validSide(match.home) || !validSide(match.away) || (match.home && match.home === match.away)) return 'The fixture teams are invalid.';
    fixtures.add(match.id);
    for (const [report, complete] of [[match.report, true], [match.draft, false]]) {
      if (report === null) continue;
      const error = validateReport(report, match, state, complete);
      if (error) return error;
    }
    if (match.history.some(entry => !record(entry) || typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at)) || validateReport(entry.report, match, state, true))) return 'The report history contains an invalid entry.';
  }
  return '';
}
