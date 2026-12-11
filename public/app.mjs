import {
  categories, colours, defaultRules, emptyTournament, fixtureConflict, fixtureReady, identifier,
  importRoster, leaderboard, maxStatCount, normal, readRoster, standings, statLabels, validateReport,
} from './tournament.mjs';
import { sampleTournament } from './demo.mjs';

const main = document.querySelector('main');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const tournamentPicker = document.querySelector('#tournament-picker');
const adminAccess = document.querySelector('#admin-access');
const pages = { overview: 'Overview', teams: 'Teams & players', fixtures: 'Fixtures', standings: 'Standings', awards: 'Player awards', settings: 'Scoring rules' };
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', weekday: 'short' });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const historyFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let state, revision, tournamentId, noticeTimer;
let saving = false;
let admin = false;
let fixtureFilter = 'all';
let importPreview;

const esc = (value = '') => String(value).replace(/[&<>"']/g, mark => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[mark]);
const entry = (action, label, style = '', id = '') => `<button type="button" class="button ${style}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const team = id => state.teams.find(candidate => candidate.id === id);
const playerName = id => state.players.find(player => player.id === id)?.name ?? 'Player';
const empty = text => `<p class="empty">${text}</p>`;
const label = (text, input, extra = '') => `<label class="field ${extra}">${esc(text)}${input}</label>`;
const badge = match => match.draft ? ['draft', match.report ? 'Final · edit draft' : 'Draft'] : match.report ? ['confirmed', 'Final'] : ['', 'Scheduled'];
const sortedFixtures = () => [...state.fixtures].sort((a, b) => a.kickoff.localeCompare(b.kickoff));
const confirmedCount = () => state.fixtures.filter(match => match.report).length;
const awardRows = key => admin ? leaderboard(state, key) : state.publicAwards?.[key] ?? [];

function crest(club) {
  const letters = club.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return `<span class="crest ${club.colour}" aria-hidden="true">${esc(letters)}</span>`;
}

const clubName = club => `<span class="club">${crest(club)}<span>${esc(club.name)}</span></span>`;
const subhead = (title, subtitle, actions = '') => `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="actions">${actions}</div></div>`;
const panel = (title, content, action = '', caption = '') => `<section class="panel"><div class="panel-head"><div><h2>${title}</h2>${caption ? `<p>${caption}</p>` : ''}</div>${action}</div>${content}</section>`;
const headerCell = (text, numeric = false) => `<th scope="col"${numeric ? ' class="numeric"' : ''}>${text}</th>`;
const cell = (text, classes = '') => `<td${classes ? ' class="' + classes + '"' : ''}>${text}</td>`;

function fixtureLine(match, full = false) {
  const ready = fixtureReady(match);
  const [statusClass, status] = ready ? badge(match) : ['', 'Awaiting teams'];
  const date = new Date(match.kickoff);
  const end = new Date(date.getTime() + match.duration * 60_000);
  const score = match.report ? `${match.report.homeGoals}–${match.report.awayGoals}` : 'vs';
  const home = team(match.home), away = team(match.away);
  const group = home?.group && home.group === away?.group ? 'Group ' + home.group : '';
  const stage = match.knockout?.label ?? group;
  const side = (club, qualifier) => club ? clubName(club) : `<span>${esc(qualifier)}</span>`;
  return `<article class="match-line"><div>
    <p class="match-meta">${stage ? esc(stage) + ' · ' : ''}${dateFormat.format(date)} · ${timeFormat.format(date)}–${timeFormat.format(end)}</p>
    <div class="match-team">${side(home, match.knockout?.homeFrom)}<span class="versus">${score}</span>${side(away, match.knockout?.awayFrom)}</div>
    </div><div class="actions">${full ? `<span class="badge ${statusClass}">${status}</span>` : ''}
    ${admin ? (ready ? entry('report', match.report ? 'View result' : 'Report', 'small', match.id) : entry('fixture', 'Set teams', 'small', match.id)) : ''}
    ${admin && full && ready ? entry('fixture', 'Edit fixture', 'small', match.id) : ''}</div></article>`;
}

function table(compact = false, group) {
  const key = group === undefined ? 'all' : group ?? 'ungrouped';
  const teams = admin ? standings(state, group) : state.publicTables?.[key] ?? [];
  if (!teams.length) return empty('No standings are available yet.');
  const heads = compact ? ['P', 'GD', 'Pts'] : ['P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'];
  const title = group ? 'Group ' + group + ' standings table' : 'Team standings table';
  return `<div class="table-scroll" tabindex="0" aria-label="${esc(title)}"><table class="${compact ? 'compact' : ''}">
    <thead><tr>${headerCell('#')}${headerCell('Team')}${heads.map(text => headerCell(text, true)).join('')}</tr></thead>
    <tbody>${teams.map(row => {
      const counts = compact ? [row.played] : [row.played, row.won, row.drawn, row.lost, row.gf, row.ga];
      return `<tr>${cell(row.rank, 'rank')}${cell(clubName(row))}${counts.map(value => cell(value, 'numeric')).join('')}${cell((row.gd > 0 ? '+' : '') + row.gd, 'numeric')}${cell(row.points, 'numeric points')}</tr>`;
    }).join('')}</tbody></table></div>`;
}

function standingsTables(compact = false) {
  const groups = [...new Set(state.teams.map(club => club.group).filter(Boolean))].sort();
  if (!groups.length) return table(compact);
  if (state.teams.some(club => !club.group)) groups.push(null);
  return groups.map(group =>
    `<section class="standings-group"><h3>${group ? 'Group ' + esc(group) : 'Ungrouped'}</h3>${table(compact, group)}</section>`).join('');
}

function awardTiles() {
  return `<div class="award-preview">${Object.entries(categories).map(([key, category]) => {
    const leaders = awardRows(key).filter(row => row.rank === 1);
    const leading = leaders.length > 1 ? 'Shared lead · ' + leaders.length + ' players' : leaders[0]?.name || 'Awaiting stats';
    return `<a href="#awards/${key}"><strong>${category.name}</strong><small>${esc(leading)}</small>${leaders.length ? `<strong class="points">${leaders[0].points} pts</strong>` : ''}</a>`;
  }).join('')}</div>`;
}

function overviewPage() {
  const upcoming = sortedFixtures().filter(match => !match.report).slice(0, 3);
  const actions = admin
    ? entry('fixture', 'Schedule match', 'lime') + (state.sample ? entry('start-real', 'Start your tournament', 'on-dark') : entry('import', 'Import roster', 'on-dark'))
    : '<a class="button lime" href="#fixtures">View fixtures</a><a class="button on-dark" href="#standings">Standings</a>';
  return `<section class="hero"><div class="pitch-art" aria-hidden="true"><i></i><i></i></div>
    <div class="hero-copy">${state.sample ? '<span class="tag">Sample tournament</span>' : ''}
    <h1>${esc(state.name)}</h1><p>${admin ? 'Manage fixtures, record results, and track player awards.' : 'Follow fixtures, scores, and player awards.'}</p>
    <div class="actions">${actions}</div></div></section>
    <div class="summary${admin ? '' : ' viewer-summary'}">${[
      ['♙', state.teams.length, 'Registered teams'], ...(admin ? [['⦿', state.players.length, 'Registered players']] : []),
      ['▦', state.fixtures.length, 'Total fixtures'], ['✓', confirmedCount(), 'Confirmed results'],
    ].map(([symbol, count, text]) => `<article><span aria-hidden="true">${symbol}</span><div><strong>${count}</strong><small>${text}</small></div></article>`).join('')}</div>
    <div class="overview-grid">${panel('Upcoming fixtures', upcoming.length ? upcoming.map(match => fixtureLine(match)).join('') : empty('Add a fixture to begin scheduling matches.'), '<a class="text-link" href="#fixtures">All fixtures</a>')}
    ${panel('Team standings', standingsTables(true), '<a class="text-link" href="#standings">Full table</a>')}</div>
    ${panel('Award leaders', awardTiles(), '<a class="text-link" href="#awards">All awards</a>')}`;
}

function teamsPage() {
  const cards = state.teams.map(club => {
    const players = state.players.filter(player => player.teamId === club.id);
    const heading = clubName(club);
    const actions = `<div class="actions">${entry('team', 'Edit', 'small', club.id)}${entry('player', '+ Player', 'small', club.id)}</div>`;
    const roster = players.length ? `<div class="table-scroll"><table><thead><tr>${headerCell('No.')}${headerCell('Player')}${headerCell('Action', true)}</tr></thead><tbody>
      ${players.map(player => `<tr>${cell(esc(player.number || '—'))}${cell(esc(player.name))}${cell(entry('edit-player', 'Edit', 'small', player.id))}</tr>`).join('')}</tbody></table></div>` : empty('Add a player to this squad.');
    return panel(heading, roster, actions, players.length + (players.length === 1 ? ' player' : ' players'));
  });
  return subhead('Teams &amp; players', 'Manage squads or upload a roster spreadsheet.', entry('import', 'Import CSV') + entry('team', '+ Add team', 'primary')) +
    (cards.length ? `<div class="team-grid">${cards.join('')}</div>` : panel('Squads', empty('Create a team manually or import your roster to get started.')));
}

function fixturesPage() {
  const filters = { all: 'All fixtures', scheduled: 'Scheduled', ...(admin && { draft: 'Drafts' }), final: 'Final' };
  const matches = sortedFixtures().filter(match => ({
    all: true, scheduled: !match.report && !match.draft, draft: !!match.draft, final: !!match.report,
  })[fixtureFilter]);
  const groupMatches = matches.filter(match => !match.knockout);
  const knockout = matches.filter(match => match.knockout);
  return subhead('Fixtures', admin ? 'Schedule matches, then record and confirm results.' : 'Kickoff times and confirmed results.', admin ? entry('fixture', '+ Schedule match', 'primary') : '') +
    `<div class="filter-bar" role="group" aria-label="Fixture status">${Object.entries(filters).map(([key, text]) => `<button class="button" type="button" data-action="filter" data-id="${key}" aria-pressed="${key === fixtureFilter}">${text}</button>`).join('')}</div>
    ${groupMatches.length || !knockout.length ? panel(filters[fixtureFilter], groupMatches.length ? groupMatches.map(match => fixtureLine(match, true)).join('') : empty('There are no fixtures in this view.')) : ''}
    ${knockout.length ? panel('Knockout bracket', knockout.map(match => fixtureLine(match, true)).join('')) : ''}`;
}

function standingsPage() {
  const { win, draw, loss } = state.rules ?? {};
  return subhead('Standings', 'Standings update after each confirmed league or group-stage result.') +
    panel('Team table', standingsTables(), admin ? '<a class="text-link" href="#settings">Scoring rules</a>' : '',
      admin ? `${win} for a win · ${draw} for a draw · ${loss} for a loss · Goal difference, then goals scored` : '');
}

function awardsPage(key = 'attack') {
  const selected = Object.hasOwn(categories, key) ? key : 'attack';
  const category = categories[selected];
  const rows = awardRows(selected);
  const buttons = Object.entries(categories).map(([id, item]) =>
    `<a class="button ${selected === id ? 'primary' : ''}" href="#awards/${id}" ${selected === id ? 'aria-current="true"' : ''}>${item.name}</a>`).join('');
  const contents = rows.length ? `<div class="table-scroll" tabindex="0" aria-label="Player leaderboard table"><table>
    <thead><tr>${headerCell('#')}${headerCell('Player')}${headerCell('Team')}${headerCell('Played', true)}${category.fields.map(field => headerCell(statLabels[field], true)).join('')}${headerCell('Points', true)}</tr></thead>
    <tbody>${rows.map(row => `<tr>${cell(row.rank, 'rank')}${cell(esc(row.name))}${cell(clubName(team(row.teamId)))}${cell(row.appearances, 'numeric')}
      ${category.fields.map(field => cell(row.tracked[field] ? row.counts[field] : '—', 'numeric')).join('')}${cell(row.points, 'numeric points')}</tr>`).join('')}</tbody></table></div>` : empty('No qualifying stats have been confirmed for this award.');
  return subhead('Player awards', 'Rank players by total points. Players on equal points share the same place.') +
    `<nav class="filter-bar" aria-label="Award categories">${buttons}</nav>` + panel(category.name, contents, '', 'A dash means this stat has no recorded value for the player.');
}

function settingsPage() {
  const ruleLabels = { win: 'Win', draw: 'Draw', loss: 'Loss', ...statLabels };
  const awardFields = Object.values(categories).flatMap(category => category.fields);
  const weights = keys => keys.map(key => label(ruleLabels[key], `<input name="${key}" type="number" min="-100" max="100" required value="${state.rules[key]}">`)).join('');
  return subhead('Scoring rules', 'Choose how many points each result and player action earns.') +
    `<form class="panel settings-form" data-form="settings"><div class="panel-head"><h2>Tournament settings</h2></div><div class="settings-body">
    ${label('Tournament name', `<input name="name" required maxlength="80" value="${esc(state.name)}">`)}
    <div class="settings-grid"><h3>Team points</h3>${weights(['win', 'draw', 'loss'])}<h3>Player points</h3>${weights(awardFields)}</div>
    <p class="help danger-zone">Player points are calculated from the Goals, Defense, and Saves counters. Saving these rules recalculates the rankings.</p>
    <p class="error" role="alert"></p><button class="button primary">Save scoring rules</button></div></form>
    ${state.sample ? panel('Sample tournament', '<p class="empty">Start a blank tournament when your real roster is ready.</p>', entry('start-real', 'Start your tournament', 'small')) : ''}`;
}

function render() {
  const [section, type] = location.hash.slice(1).split('/');
  const route = Object.hasOwn(pages, section) && (admin || !['teams', 'settings'].includes(section)) ? section : 'overview';
  const content = { overview: overviewPage, teams: teamsPage, fixtures: fixturesPage, standings: standingsPage, awards: awardsPage, settings: settingsPage };
  document.querySelector('#page-title').textContent = pages[route];
  tournamentPicker.selectedOptions[0].textContent = state.name;
  adminAccess.textContent = admin ? 'Sign out' : 'Admin sign in';
  for (const element of document.querySelectorAll('[data-admin-only]')) element.hidden = !admin;
  for (const link of document.querySelectorAll('.nav a')) {
    if (link.dataset.page === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  main.innerHTML = content[route](type);
}

function modal(title, kind, content, footer, { id = '', wide = false } = {}) {
  dialog.classList.toggle('wide', wide);
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${entry('close', 'Close', 'small')}</div>
    <form class="dialog-body" data-form="${kind}" data-id="${esc(id)}">${content}<p class="error" role="alert"></p><div class="dialog-actions">${footer}</div></form>`;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('input:not([type="hidden"], [disabled]), select:not([disabled])') ?? dialog.querySelector('[data-action="close"]'))?.focus();
}

const saveButton = (text, name = '') => `<button type="submit" class="button primary" value="${name}">${text}</button>`;
function signInDialog() {
  modal('Admin sign in', 'sign-in', `<div class="signin-fields">
    ${label('Username', '<input name="username" autocomplete="username" maxlength="80" required>')}
    ${label('Password', '<input name="password" type="password" autocomplete="current-password" maxlength="256" required>')}
    </div>`, saveButton('Sign in'));
}

async function changeSession(method, body, form) {
  const button = form?.querySelector('button[type="submit"]') ?? adminAccess;
  saving = button.disabled = true;
  if (form) formError(form, '');
  try {
    const result = await fetch('/api/admin/session', {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!result.ok) throw new Error((await result.json()).error || 'The request could not be completed.');
    location.reload();
  } catch (error) {
    if (form) formError(form, error.message);
    else say(error.message);
  } finally {
    saving = button.disabled = false;
  }
}

const options = (teams, selected, placeholder = 'Select a team') => `<option value="">${esc(placeholder)}</option>${teams.map(club =>
  `<option value="${esc(club.id)}"${club.id === selected ? ' selected' : ''}>${esc(club.name)}</option>`).join('')}`;

function fixtureDialog(id) {
  const match = state.fixtures.find(item => item.id === id);
  if (state.teams.length < 2) {
    modal('Schedule a match', 'message', '<p>Add at least two teams before scheduling a fixture.</p>', '<a class="button primary" href="#teams">Go to teams</a>');
    return;
  }
  const teamsLocked = !!(match?.report || match?.draft);
  const knockout = match?.knockout;
  const selection = (name, value, placeholder) => `<select name="${name}" ${knockout ? '' : 'required'} ${teamsLocked ? 'disabled' : ''}>${options(state.teams, value, placeholder)}</select>`;
  modal(knockout?.label ?? (match ? 'Edit fixture' : 'Schedule a match'), 'fixture', `<div class="form-grid">
    ${label(knockout?.homeFrom ?? 'Home team', selection('home', match?.home, knockout?.homeFrom))}
    ${label(knockout?.awayFrom ?? 'Away team', selection('away', match?.away, knockout?.awayFrom))}
    ${label('Kickoff', `<input type="datetime-local" name="kickoff" required value="${esc(match?.kickoff)}">`)}
    ${label('Duration in minutes', `<input type="number" name="duration" min="1" max="600" value="${match?.duration ?? 60}" required>`)}
    </div>`, (match && !match.report ? entry('delete-fixture', 'Remove fixture', 'danger', id) : '') + saveButton(match ? 'Save fixture' : 'Schedule match'), { id });
}

function reportCounter(player, key, text, stats) {
  const id = 'stat-' + player.id + '-' + key;
  const value = stats?.[key];
  const counterName = text + ' for ' + player.name;
  return `<div class="report-counter">
    <label class="counter-label" for="${id}">${text}</label>
    <div class="counter-control">
      <button type="button" data-action="counter" data-step="-1" aria-label="${esc('Decrease ' + counterName)}" ${value > 0 ? '' : 'disabled'}>↓</button>
      <input id="${id}" type="number" min="0" max="${maxStatCount}" inputmode="numeric" data-stat="${key}" value="${value ?? ''}"
        placeholder="—" ${stats ? '' : 'disabled'} aria-label="${esc(counterName)}">
      <button type="button" data-action="counter" data-step="1" aria-label="${esc('Increase ' + counterName)}" ${stats && value !== maxStatCount ? '' : 'disabled'}>↑</button>
    </div>
  </div>`;
}

function reportSquad(club, report) {
  const players = state.players.filter(player => player.teamId === club.id);
  const rows = players.map(player => {
    const stats = report.players[player.id];
    const name = player.number ? '#' + player.number + ' ' + player.name : player.name;
    const counterGroup = 'counters-' + player.id;
    return `<li class="report-player" data-player="${player.id}">
      <button type="button" class="report-select" data-action="select-player" aria-controls="${counterGroup}" aria-pressed="${Boolean(stats)}">
        <span>${esc(name)}</span><span class="report-selection" aria-hidden="true">${stats ? 'Played' : 'Select'}</span>
      </button>
      <div class="report-counters" id="${counterGroup}" ${stats ? '' : 'hidden'}>${Object.entries(statLabels).map(([key, text]) => reportCounter(player, key, text, stats)).join('')}</div>
    </li>`;
  }).join('');
  return `<section class="report-team"><h3>${esc(club.name)}</h3>${rows ? `<ul class="report-roster" role="list">${rows}</ul>` : '<p class="help">This team has no registered players yet.</p>'}</section>`;
}

function reportHistory(match) {
  if (!match.history.length) return '';
  return `<details class="history"><summary>Correction history (${match.history.length})</summary><ul>${[...match.history].reverse().map(({ at, report }) =>
    `<li><strong>${report.homeGoals}–${report.awayGoals}</strong> · Replaced ${historyFormat.format(new Date(at))}
    ${Object.keys(report.players).length ? `<ul>${Object.entries(report.players).map(([id, stats]) =>
      `<li>${esc(playerName(id))}${Object.keys(stats).length ? ' · ' + Object.entries(stats).map(([key, count]) => esc(statLabels[key] + ' ' + count)).join(', ') : ''}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></details>`;
}

function reportDialog(id) {
  const match = state.fixtures.find(item => item.id === id);
  const home = team(match.home), away = team(match.away);
  const report = match.draft ?? match.report ?? { homeGoals: null, awayGoals: null, players: {} };
  const score = (club, key) => label(club.name + ' goals', `<input type="number" name="${key}" min="0" max="99" value="${report[key] ?? ''}">`);
  modal('Match report', 'report', `<p class="help">Tap a player to mark them as played. Use ↑ and ↓ to record their stats.</p>
    <div class="form-grid">${score(home, 'homeGoals')}${score(away, 'awayGoals')}</div>
    ${reportSquad(home, report)}${reportSquad(away, report)}${reportHistory(match)}`,
  `<button type="submit" class="button" value="draft">Save draft</button>${saveButton(match.report ? 'Confirm correction' : 'Confirm result', 'confirm')}`, { id, wide: true });
}

function teamDialog(id) {
  const club = id ? team(id) : null;
  modal(club ? 'Edit team' : 'Add team', 'team', label('Team name',
    `<input name="name" required maxlength="70" value="${esc(club?.name)}" placeholder="Team name">`),
  saveButton(club ? 'Save team' : 'Add team'), { id });
}

function playerDialog(teamId, playerId = '') {
  const player = state.players.find(item => item.id === playerId);
  const club = team(teamId);
  modal(player ? 'Edit player' : 'Add player', 'player', `<p class="help">${esc(club.name)}</p>
    <input type="hidden" name="teamId" value="${club.id}">
    <div class="form-grid">${label('Player name', `<input name="name" required maxlength="80" value="${esc(player?.name)}">`)}
    ${label('Shirt number (optional)', `<input name="number" type="number" min="0" max="999" value="${esc(player?.number)}">`)}</div>`,
  saveButton(player ? 'Save player' : 'Add player'), { id: playerId });
}

function importDialog() {
  importPreview = null;
  modal('Import teams and players', 'import', `<p class="help">Upload a CSV from Excel or Google Sheets. Use one row per player with team, player, and optional number columns. Existing matching entries are skipped.</p>
    ${entry('template', 'Download CSV template', 'small')}<br><br>
    ${label('Roster CSV', '<input type="file" id="roster-file" accept=".csv,text/csv" required>')}
    <div id="roster-preview" aria-live="polite"></div>`, '<button class="button primary" type="submit" disabled>Import roster</button>');
}

function realDialog() {
  modal('Start your tournament', 'start-real',
    '<p class="help">This replaces the sample squads, fixtures, and any edits you made to them with a blank tournament.</p>' +
    label('Tournament name', '<input name="name" maxlength="80" required value="CPL">'),
  saveButton('Start blank tournament'));
}

function say(message) {
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

function formError(form, message) {
  form.querySelector('.error').textContent = message;
}

async function save(next, message, form) {
  if (saving) return;
  saving = true;
  tournamentPicker.disabled = true;
  formError(form, '');
  const buttons = [...form.querySelectorAll('button[type="submit"], button:not([type])')].filter(button => !button.disabled);
  buttons.forEach(button => { button.disabled = true; });
  try {
    const response = await fetch('/api/tournaments/' + tournamentId, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, state: next }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The tournament could not be saved.');
    state = next;
    revision = result.revision;
    if (dialog.open) dialog.close();
    render();
    say(message);
  } catch (error) {
    formError(form, error.message);
  } finally {
    saving = false;
    tournamentPicker.disabled = tournamentPicker.options.length < 2;
    buttons.forEach(button => { button.disabled = false; });
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['team,player,number\r\nNorthside FC,Example Player,9\r\n'], { type: 'text/csv' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'cpl-roster-template.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function syncCounter(counter, enabled) {
  const input = counter.querySelector('[data-stat]');
  const value = input.valueAsNumber;
  input.disabled = !enabled;
  counter.querySelector('[data-step="-1"]').disabled = !enabled || !(value > 0);
  counter.querySelector('[data-step="1"]').disabled = !enabled || value >= maxStatCount;
}

function selectReportPlayer(button) {
  const selected = button.getAttribute('aria-pressed') === 'false';
  const counters = document.getElementById(button.getAttribute('aria-controls'));
  button.setAttribute('aria-pressed', String(selected));
  button.querySelector('.report-selection').textContent = selected ? 'Played' : 'Select';
  counters.hidden = !selected;
  for (const counter of counters.querySelectorAll('.report-counter')) syncCounter(counter, selected);
}

function stepCounter(button) {
  const counter = button.closest('.report-counter');
  const input = counter.querySelector('[data-stat]');
  const current = Math.trunc(input.valueAsNumber || 0);
  input.valueAsNumber = Math.max(0, Math.min(maxStatCount, current + Number(button.dataset.step)));
  syncCounter(counter, true);
  if (button.disabled) input.focus();
}

function handleClick(event) {
  const button = event.target.closest('[data-action]');
  if (dialog.open && event.target.closest('a[href^="#"]')) dialog.close();
  if (!button || saving) return;
  const { action, id } = button.dataset;
  if (action === 'close') { dialog.close(); return; }
  if (action === 'admin') {
    if (admin) changeSession('DELETE', {});
    else signInDialog();
    return;
  }
  if (!state || (!admin && action !== 'filter')) return;
  const actions = {
    fixture: () => fixtureDialog(id),
    report: () => reportDialog(id),
    team: () => teamDialog(id),
    player: () => playerDialog(id),
    'edit-player': () => playerDialog(state.players.find(player => player.id === id).teamId, id),
    'start-real': realDialog,
    import: importDialog,
    template: downloadTemplate,
    'select-player': () => selectReportPlayer(button),
    counter: () => stepCounter(button),
    filter: () => {
      fixtureFilter = id;
      render();
      main.querySelector('[aria-pressed="true"]')?.focus();
    },
    'delete-fixture': () => {
      if (!confirm('Remove this fixture and any unconfirmed draft report?')) return;
      const next = { ...state, fixtures: state.fixtures.filter(match => match.id !== id) };
      save(next, 'Fixture removed.', dialog.querySelector('form'));
    },
  };
  actions[action]?.();
}

async function handleChange(event) {
  const control = event.target;
  if (control.id !== 'roster-file') return;
  const file = control.files[0];
  const form = control.form;
  const submit = form.querySelector('[type="submit"]');
  const preview = form.querySelector('#roster-preview');
  submit.disabled = true;
  importPreview = null;
  preview.replaceChildren();
  formError(form, '');
  if (!file) return;
  try {
    if (file.size > 300_000) throw new Error('Choose a CSV smaller than 300 KB.');
    const result = readRoster(await file.text());
    if (!control.isConnected || control.files[0] !== file) return;
    if (result.errors.length) throw new Error(result.errors.slice(0, 5).join(' '));
    const next = importRoster(state, result.rows);
    const newPlayers = next.players.length - state.players.length;
    const newTeams = next.teams.length - state.teams.length;
    const count = (number, singular, plural) => number + ' ' + (number === 1 ? singular : plural);
    preview.innerHTML = `<p>${count(newTeams, 'new team', 'new teams')} · ${count(newPlayers, 'new player', 'new players')} · ${result.rows.length - newPlayers} skipped</p>
      <div class="table-scroll"><table><thead><tr>${headerCell('Team')}${headerCell('Player')}${headerCell('No.')}</tr></thead>
      <tbody>${result.rows.slice(0, 5).map(row => `<tr>${cell(esc(row.team))}${cell(esc(row.name))}${cell(esc(row.number || '—'))}</tr>`).join('')}</tbody></table></div>
      ${result.rows.length > 5 ? '<p class="help">Showing the first five rows.</p>' : ''}`;
    importPreview = next;
    submit.disabled = !newPlayers;
  } catch (error) {
    formError(form, error.message);
  }
}

function readMatchReport(form, values) {
  const report = { homeGoals: values.homeGoals === '' ? null : Number(values.homeGoals), awayGoals: values.awayGoals === '' ? null : Number(values.awayGoals), players: {} };
  for (const row of form.querySelectorAll('[data-player]')) {
    if (row.querySelector('.report-select').getAttribute('aria-pressed') !== 'true') continue;
    report.players[row.dataset.player] = Object.fromEntries([...row.querySelectorAll('[data-stat]')]
      .filter(input => input.value !== '').map(input => [input.dataset.stat, Number(input.value)]));
  }
  return report;
}

function handleSubmit(event) {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  if (saving) return;
  const id = form.dataset.id;
  const values = Object.fromEntries(new FormData(form));
  if (kind === 'sign-in') { changeSession('POST', values, form); return; }
  if (!admin || !state) return;
  const next = structuredClone(state);
  const mutation = {
    team() {
      const name = values.name.trim();
      if (!name) throw new Error('Enter a team name.');
      if (next.teams.some(club => club.id !== id && normal(club.name) === normal(name))) throw new Error('A team with this name already exists.');
      if (id) next.teams.find(club => club.id === id).name = name;
      else next.teams.push({ id: identifier(), name, colour: colours[next.teams.length % colours.length] });
      return 'Team saved.';
    },
    player() {
      const name = values.name.trim();
      if (!name) throw new Error('Enter a player name.');
      const number = values.number ? String(Number(values.number)) : '';
      if (next.players.some(player => player.id !== id && player.teamId === values.teamId && normal(player.name) === normal(name) && player.number === number)) throw new Error('This squad already has a matching player.');
      if (id) Object.assign(next.players.find(player => player.id === id), { name, number });
      else next.players.push({ id: identifier(), name, teamId: values.teamId, number });
      return 'Player saved.';
    },
    fixture() {
      const previous = next.fixtures.find(match => match.id === id);
      const candidate = { id: id || identifier(), history: [], report: null, draft: null, ...previous,
        home: (values.home ?? previous?.home) || null, away: (values.away ?? previous?.away) || null,
        kickoff: values.kickoff, duration: Number(values.duration) };
      if (candidate.home && candidate.home === candidate.away) throw new Error('Choose two different teams.');
      const problem = fixtureConflict(candidate, next.fixtures);
      if (problem) throw new Error(problem);
      if (previous) Object.assign(previous, candidate);
      else next.fixtures.push(candidate);
      return previous ? 'Fixture updated.' : 'Match scheduled.';
    },
    report() {
      const match = next.fixtures.find(fixture => fixture.id === id);
      const report = readMatchReport(form, values);
      const complete = event.submitter?.value === 'confirm';
      const problem = validateReport(report, match, next, complete);
      if (problem) throw new Error(problem);
      if (!complete) { match.draft = report; return 'Draft saved.'; }
      if (match.report && JSON.stringify(match.report) !== JSON.stringify(report)) {
        match.history.push({ at: new Date().toISOString(), report: match.report });
      }
      match.report = report;
      match.draft = null;
      return 'Result confirmed. Rankings updated.';
    },
    settings() {
      next.name = values.name.trim();
      if (!next.name) throw new Error('Enter a tournament name.');
      for (const key of Object.keys(defaultRules)) next.rules[key] = Number(values[key]);
      return 'Scoring rules saved. Rankings updated.';
    },
  };
  try {
    if (kind === 'import' && importPreview) save(importPreview, 'Roster imported.', form);
    else if (kind === 'start-real') {
      const name = values.name.trim();
      if (!name) throw new Error('Enter a tournament name.');
      save({ ...emptyTournament(), name }, 'Your tournament is ready.', form);
    } else if (mutation[kind]) {
      const message = mutation[kind]();
      save(next, message, form);
    }
  } catch (error) {
    formError(form, error.message);
  }
}

async function load() {
  try {
    const list = await fetch('/api/tournaments');
    if (!list.ok) throw new Error('The tournaments could not be listed.');
    const { tournaments } = await list.json();
    const requested = new URLSearchParams(location.search).get('tournament');
    const selected = tournaments.find(tournament => tournament.id === requested) ?? tournaments[0];
    tournamentId = selected?.id ?? 'default';
    const response = await fetch('/api/tournaments/' + tournamentId);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The tournament could not be loaded.');
    admin = result.admin === true;
    state = result.state ?? (admin ? sampleTournament() : { name: 'CPL', teams: [], fixtures: [] });
    revision = result.revision;
    const options = tournaments.length ? tournaments : [{ id: tournamentId, name: state.name }];
    tournamentPicker.replaceChildren(...options.map(({ id, name }) => new Option(name, id)));
    tournamentPicker.value = tournamentId;
    tournamentPicker.disabled = options.length < 2;
    render();
  } catch (error) {
    tournamentPicker.replaceChildren(new Option('Unavailable', ''));
    tournamentPicker.disabled = true;
    main.innerHTML = `<section class="panel"><div class="panel-head"><h1>Could not open CPL</h1></div><p class="empty">${esc(error.message)} Reload the page to try again.</p></section>`;
  }
}

document.addEventListener('click', handleClick);
document.addEventListener('change', handleChange);
dialog.addEventListener('input', ({ target }) => {
  if (target.matches('[data-stat]')) syncCounter(target.closest('.report-counter'), !target.disabled);
});
document.addEventListener('submit', handleSubmit);
tournamentPicker.addEventListener('change', () => {
  const url = new URL(location.href);
  url.searchParams.set('tournament', tournamentPicker.value);
  location.assign(url);
});
dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
window.addEventListener('hashchange', () => {
  if (!state) return;
  render();
  main.focus();
});
load();
