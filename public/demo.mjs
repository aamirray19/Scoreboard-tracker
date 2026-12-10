import { colours, emptyTournament } from './tournament.mjs';

export function sampleTournament() {
  const state = { ...emptyTournament(), name: 'The Touchline Cup', sample: true };
  const rosters = [
    ['Northside FC', ['Ethan Brooks', 'Mateo Reed', 'Liam Hudson', 'Jude Parker', 'Theo Morgan', 'Isaac Moore']],
    ['Eastfield Athletic', ['Riley Stone', 'Nico James', 'Hugo Lane', 'Max O’Connor', 'Jacob Ellis', 'Owen Ford']],
    ['Riverside Rovers', ['Amir Davies', 'Ben Carter', 'Sam Laurent', 'Kai Patel', 'Leo Wells', 'Finn Hart']],
    ['Southbank United', ['Jamie Bell', 'Ali Foster', 'Noah Quinn', 'Luke Gray', 'Milo Rose', 'Adam Kent']],
    ['West End City', ['Tariq Brown', 'Arlo Mills', 'Harry Cook', 'Alex King', 'Rory Walker', 'Eli Price']],
    ['Hillcrest FC', ['Cameron White', 'Ari Green', 'Jesse Dean', 'Dylan Shaw', 'Tom Bailey', 'Jay Singh']],
  ];
  for (const [index, [name, names]] of rosters.entries()) {
    const team = { id: 't' + index, name, colour: colours[index] };
    state.teams.push(team);
    for (const [player, playerName] of names.entries()) {
      state.players.push({ id: 'p' + index + '-' + player, name: playerName, teamId: team.id, number: String([9, 4, 1, 11, 6, 8][player]) });
    }
  }
  const kickoff = (days, hour) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const datePart = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-');
    return datePart + 'T' + hour;
  };
  const confirmed = (home, away, homeGoals, awayGoals, days, hour) => ({
    home: 't' + home, away: 't' + away, kickoff: kickoff(days, hour), pitch: 'Pitch 1',
    report: { homeGoals, awayGoals, players: {
      ['p' + home + '-0']: { goals: homeGoals, tackles: 1 },
      ['p' + home + '-1']: { tackles: home + 2, interceptions: 2, blocks: 1 },
      ['p' + home + '-2']: { saves: 3 + home },
      ['p' + away + '-0']: { goals: awayGoals, tackles: 1 },
      ['p' + away + '-1']: { tackles: away + 1, interceptions: 2, blocks: 2 },
      ['p' + away + '-2']: { saves: 2 + away },
    } },
  });
  state.fixtures = [
    confirmed(0, 1, 3, 1, -6, '09:00'),
    confirmed(2, 3, 2, 2, -6, '11:00'),
    confirmed(4, 5, 2, 0, -5, '09:00'),
    confirmed(0, 2, 2, 0, -4, '09:00'),
    confirmed(1, 4, 1, 1, -4, '11:00'),
    { home: 't0', away: 't3', kickoff: kickoff(2, '09:30'), pitch: 'Pitch 1', report: null },
    { home: 't1', away: 't5', kickoff: kickoff(2, '11:00'), pitch: 'Pitch 1', report: null },
    { home: 't2', away: 't4', kickoff: kickoff(3, '10:00'), pitch: 'Pitch 2', report: null },
  ].map((fixture, index) => ({ ...fixture, id: 'f' + index, duration: 60, history: [], draft: null }));
  return state;
}
