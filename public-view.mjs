import { categories, leaderboard, standings } from './public/tournament.mjs';

const clubInfo = ({ id, name, colour, group }) => ({ id, name, colour, group });
const tableInfo = ({ rank, played, won, drawn, lost, gf, ga, gd, points, ...club }) =>
  ({ ...clubInfo(club), rank, played, won, drawn, lost, gf, ga, gd, points });

export function publicTournament(state) {
  const groups = new Set(state.teams.map(team => team.group ?? null));
  const tables = [['all', standings(state).map(tableInfo)]];
  for (const group of groups) tables.push([group ?? 'ungrouped', standings(state, group).map(tableInfo)]);
  const awards = Object.entries(categories).map(([key, category]) => {
    const countsFor = counts => Object.fromEntries(category.fields.map(field => [field, counts[field]]));
    return [key, leaderboard(state, key).map(({ id, name, teamId, appearances, rank, points, counts, tracked }) =>
      ({ id, name, teamId, appearances, rank, points, counts: countsFor(counts), tracked: countsFor(tracked) }))];
  });
  return {
    name: state.name,
    teams: state.teams.map(clubInfo),
    fixtures: state.fixtures.map(({ id, home, away, kickoff, duration, knockout, report }) => ({
      id, home, away, kickoff, duration,
      ...(knockout && { knockout: { label: knockout.label, homeFrom: knockout.homeFrom, awayFrom: knockout.awayFrom } }),
      report: report ? { homeGoals: report.homeGoals, awayGoals: report.awayGoals } : null,
    })),
    publicTables: Object.fromEntries(tables),
    publicAwards: Object.fromEntries(awards),
  };
}
