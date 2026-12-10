import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyTournament, readRoster, importRoster, standings, leaderboard, fixtureConflict, validateReport, validateState } from './public/tournament.mjs';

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
    [kai.id]: { goals: 1, tackles: 2 },
    [mara.id]: { blocks: 1, saves: 5 },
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
  state.rules.blocks = 3;
  assert.equal(leaderboard(state, 'defence')[0].id, mara.id);
  assert.match(validateReport({ ...score, homeGoals: 0 }, fixture, state, true), /goals/);
});

test('scheduling detects overlapping teams and pitches, with adjacent kickoff allowed', () => {
  const first = { id: '1', home: 'a', away: 'b', kickoff: '2026-12-10T09:00', duration: 60, pitch: 'Pitch A' };
  assert.match(fixtureConflict({ ...first, id: '2', away: 'c' }, [first]), /team/i);
  assert.match(fixtureConflict({ ...first, id: '2', home: 'c', away: 'd' }, [first]), /pitch/i);
  assert.equal(fixtureConflict({ ...first, id: '2', kickoff: '2026-12-10T10:00' }, [first]), '');
  assert.equal(fixtureConflict(first, [first]), '');
});

test('validates data before saving it', () => {
  const state = tournament();
  assert.equal(validateState(state), '');
  state.players[0].teamId = 'unknown';
  assert.match(validateState(state), /player/i);
});
