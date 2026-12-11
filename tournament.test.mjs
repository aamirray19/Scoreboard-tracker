import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyTournament, readRoster, importRoster, standings, leaderboard, fixtureConflict, upgradeTournament, validateReport, validateState } from './public/tournament.mjs';

function tournament() {
  return importRoster(emptyTournament(), readRoster('team,player,number\nCity,"Kai, Jr.",7\nCounty,Mara,1').rows);
}

test('CSV supports quoted names and detects errors and duplicate squad records', () => {
  const input = 'team,player,number\r\nCity,"Kai, Jr.",7\r\nCounty,Mara,1\r\nCounty,Mara,1';
  const preview = readRoster(input);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.rows[0].name, 'Kai, Jr.');
  assert.equal(importRoster(emptyTournament(), preview.rows).players.length, 2);
  assert.equal(readRoster('team,player,number\nCity,Kai,abc').errors.length, 1);
  assert.equal(readRoster('team,player\nCity,"Kai').errors.length, 1);
});

test('confirmed scores and recorded appearances determine standings and awards', () => {
  const state = tournament();
  const [home, away] = state.teams;
  const [kai, mara] = state.players;
  const score = { homeGoals: 1, awayGoals: 0, players: {
    [kai.id]: { goals: 1, defense: 2 },
    [mara.id]: { defense: 2, saves: 5 },
  } };
  const fixture = { id: 'match', home: home.id, away: away.id, report: null, draft: score, history: [] };
  state.fixtures.push(fixture);
  assert.equal(standings(state)[0].played, 0);
  assert.deepEqual(leaderboard(state, 'defence'), []);
  fixture.report = score;
  assert.equal(validateReport(score, fixture, state, true), '');
  assert.equal(standings(state)[0].points, 3);
  assert.deepEqual(leaderboard(state, 'defence').map(player => [player.rank, player.points]), [[1, 2], [1, 2]]);
  assert.equal(leaderboard(state, 'keeper')[0].id, mara.id);
  state.rules.defense = 3;
  assert.equal(leaderboard(state, 'defence')[0].points, 6);
  assert.deepEqual(leaderboard(state, 'defence').map(player => player.rank), [1, 1]);
  assert.match(validateReport({ ...score, homeGoals: 0 }, fixture, state, true), /goals/);
});

test('confirmed reports store assists and cards alongside the three award stats', () => {
  const state = tournament();
  const [home, away] = state.teams;
  const [player] = state.players;
  const fixture = {
    id: 'match', home: home.id, away: away.id, kickoff: '2026-12-11T09:00', duration: 60,
    report: { homeGoals: 1, awayGoals: 0, players: {
      [player.id]: { goals: 1, defense: 2, saves: 3, assists: 1, yellowCards: 1, redCards: 1 },
    } },
    draft: null, history: [],
  };
  state.fixtures.push(fixture);
  assert.equal(validateState(state), '');
  assert.equal(leaderboard(state, 'attack')[0].points, state.rules.goals);
  assert.equal(leaderboard(state, 'defence')[0].points, 2 * state.rules.defense);
  assert.equal(leaderboard(state, 'keeper')[0].points, 3 * state.rules.saves);
  fixture.report.players[player.id].yellowCards = -1;
  assert.match(validateState(state), /whole numbers/);
});

test('old reports, drafts and corrections retain their tallies under the three-stat model', () => {
  const state = tournament();
  state.version = 1;
  state.rules = { win: 4, draw: 2, loss: 0, goals: 3, tackles: 2, interceptions: 1, blocks: 3, saves: 4, penaltySaves: 5 };
  const [home, away] = state.teams;
  const [kai, mara] = state.players;
  const previous = { homeGoals: 1, awayGoals: 0, players: { [kai.id]: { goals: 1, tackles: 999, interceptions: 999, blocks: 999 }, [mara.id]: { penaltySaves: 2 } } };
  const report = { ...previous, players: { [kai.id]: { tackles: 2, interceptions: 1, blocks: 2 }, [mara.id]: { saves: 4, penaltySaves: 1 } } };
  const draft = { homeGoals: null, awayGoals: null, players: { [kai.id]: { blocks: 0 }, [mara.id]: {} } };
  state.fixtures.push({
    id: 'match', home: home.id, away: away.id, kickoff: '2026-12-10T09:00', duration: 60, pitch: 'Pitch A',
    report, draft, history: [{ at: '2026-12-10T09:00:00Z', report: previous }],
  });
  const revised = upgradeTournament(state);
  const [match] = revised.fixtures;
  assert.equal(validateState(revised), '');
  assert.equal(revised.version, 2);
  assert.equal(Object.hasOwn(match, 'pitch'), false);
  assert.deepEqual(revised.rules, { win: 4, draw: 2, loss: 0, goals: 3, defense: 2, saves: 4 });
  assert.deepEqual(match.report.players, { [kai.id]: { defense: 5 }, [mara.id]: { saves: 5 } });
  assert.deepEqual(match.draft.players, { [kai.id]: { defense: 0 }, [mara.id]: {} });
  assert.deepEqual(match.history[0].report.players, { [kai.id]: { goals: 1, defense: 2997 }, [mara.id]: { saves: 2 } });
  assert.equal(leaderboard(revised, 'defence')[0].points, 10);
  assert.equal(leaderboard(revised, 'keeper')[0].points, 20);
  assert.equal(upgradeTournament(revised), revised);
  assert.equal(state.version, 1);
});

test('scheduling detects overlapping teams, with simultaneous matches for other teams allowed', () => {
  const first = { id: '1', home: 'a', away: 'b', kickoff: '2026-12-10T09:00', duration: 60 };
  assert.match(fixtureConflict({ ...first, id: '2', away: 'c' }, [first]), /team/i);
  assert.equal(fixtureConflict({ ...first, id: '2', home: 'c', away: 'd' }, [first]), '');
  assert.equal(fixtureConflict({ ...first, id: '2', kickoff: '2026-12-10T10:00' }, [first]), '');
  assert.equal(fixtureConflict(first, [first]), '');
});

test('knockout slots can await teams, and knockout results stay out of the group table', () => {
  const state = tournament();
  const [home, away] = state.teams;
  const [player] = state.players;
  home.group = away.group = 'A';
  state.teams.push({ id: 'other', name: 'Other club', colour: 'jade', group: 'B' });
  const groupMatch = {
    id: 'group', home: home.id, away: away.id, kickoff: '2026-12-12T09:00', duration: 20,
    report: { homeGoals: 1, awayGoals: 0, players: {} }, draft: null, history: [],
  };
  const semi = {
    id: 'sf1', home: null, away: null, kickoff: '2026-12-12T09:20', duration: 20,
    knockout: { label: 'Semifinal 1', homeFrom: 'Group A 1st', awayFrom: 'Group B 2nd' },
    report: null, draft: null, history: [],
  };
  state.fixtures.push(groupMatch, semi);
  assert.equal(validateState(state), '');
  assert.equal(fixtureConflict({ ...semi, id: 'sf2' }, [semi]), '');
  const result = { homeGoals: 2, awayGoals: 0, players: { [player.id]: { goals: 2 } } };
  assert.match(validateReport(result, semi, state, true), /teams/i);
  semi.home = home.id;
  semi.away = 'other';
  semi.report = result;
  assert.equal(validateState(state), '');
  assert.deepEqual(standings(state, 'A').map(row => [row.id, row.played]), [[home.id, 1], [away.id, 1]]);
  assert.deepEqual(standings(state, 'B').map(row => [row.id, row.played]), [['other', 0]]);
  assert.equal(leaderboard(state, 'attack')[0].points, 2 * state.rules.goals);
});

test('validates data before saving it', () => {
  const state = tournament();
  assert.equal(validateState(state), '');
  state.players[0].teamId = 'unknown';
  assert.match(validateState(state), /player/i);
});

test('current-version fixtures discard legacy pitch fields without changing the schedule', () => {
  const state = tournament();
  const [home, away] = state.teams;
  const match = { id: 'scheduled', home: home.id, away: away.id, kickoff: '2026-12-12T09:00',
    duration: 20, report: null, draft: null, history: [] };
  state.fixtures.push({ ...match, pitch: 'Pitch TBD' });
  const upgraded = upgradeTournament(state);
  assert.deepEqual(upgraded.fixtures, [match]);
  assert.equal(validateState(upgraded), '');
});
