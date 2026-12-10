import {
  categories, colours, defaultRules, emptyTournament, fixtureConflict, identifier,
  importRoster, leaderboard, normal, readRoster, standings, statLabels, validateReport,
} from './tournament.mjs';
import { sampleTournament } from './demo.mjs';

const main = document.querySelector('main');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const pages = { overview: 'Overview', teams: 'Teams & players', fixtures: 'Fixtures', standings: 'Standings', awards: 'Player awards', settings: 'Scoring rules' };
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', weekday: 'short' });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const historyFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let state, revision, noticeTimer;
let saving = false;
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
  const [statusClass, status] = badge(match);
  const date = new Date(match.kickoff);
  const score = match.report ? `${match.report.homeGoals}–${match.report.awayGoals}` : 'vs';
  return `<article class="match-line"><div>
    <p class="match-meta">${dateFormat.format(date)} · ${timeFormat.format(date)} · ${esc(match.pitch)}</p>
    <div class="match-team">${clubName(team(match.home))}<span class="versus">${score}</span>${clubName(team(match.away))}</div>
    </div><div class="actions">${full ? `<span class="badge ${statusClass}">${status}</span>` : ''}
    ${entry('report', match.report ? 'View result' : 'Report', 'small', match.id)}
    ${full ? entry('fixture', 'Edit fixture', 'small', match.id) : ''}</div></article>`;
}

function table(compact = false) {
  const teams = standings(state);
  if (!teams.length) return empty('Add teams to see the standings.');
  const heads = compact ? ['P', 'GD', 'Pts'] : ['P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'];
  return `<div class="table-scroll" tabindex="0" aria-label="Team standings table"><table class="${compact ? 'compact' : ''}">
    <thead><tr>${headerCell('#')}${headerCell('Team')}${heads.map(text => headerCell(text, true)).join('')}</tr></thead>
    <tbody>${teams.map(row => {
      const counts = compact ? [row.played] : [row.played, row.won, row.drawn, row.lost, row.gf, row.ga];
      return `<tr>${cell(row.rank, 'rank')}${cell(clubName(row))}${counts.map(value => cell(value, 'numeric')).join('')}${cell((row.gd > 0 ? '+' : '') + row.gd, 'numeric')}${cell(row.points, 'numeric points')}</tr>`;
    }).join('')}</tbody></table></div>`;
}

function awardTiles() {
  return `<div class="award-preview">${Object.entries(categories).map(([key, category]) => {
    const leaders = leaderboard(state, key).filter(row => row.rank === 1);
    const leading = leaders.length > 1 ? 'Shared lead · ' + leaders.length + ' players' : leaders[0]?.name || 'Awaiting stats';
    return `<a href="#awards/${key}"><strong>${category.name}</strong><small>${esc(leading)}</small>${leaders.length ? `<strong class="points">${leaders[0].points} pts</strong>` : ''}</a>`;
  }).join('')}</div>`;
}

function overviewPage() {
  const upcoming = sortedFixtures().filter(match => !match.report).slice(0, 3);
  const actions = state.sample
    ? entry('fixture', 'Schedule match', 'lime') + entry('start-real', 'Start your tournament', 'on-dark')
    : entry('fixture', 'Schedule match', 'lime') + entry('import', 'Import roster', 'on-dark');
  return `<section class="hero"><div class="pitch-art" aria-hidden="true"><i></i><i></i></div>
    <div class="hero-copy"><span class="tag">${state.sample ? 'Sample tournament' : 'Private tournament'}</span>
    <h1>${esc(state.name)}</h1><p>${state.sample ? 'Explore fixtures, match reports, and awards with sample data.' : 'Manage fixtures, record results, and track player awards.'}</p>
    <div class="actions">${actions}</div></div></section>
    <div class="summary">${[
      ['♙', state.teams.length, 'Registered teams'], ['⦿', state.players.length, 'Registered players'],
      ['▦', state.fixtures.length, 'Total fixtures'], ['✓', confirmedCount(), 'Confirmed results'],
    ].map(([symbol, count, text]) => `<article><span aria-hidden="true">${symbol}</span><div><strong>${count}</strong><small>${text}</small></div></article>`).join('')}</div>
    <div class="overview-grid">${panel('Upcoming fixtures', upcoming.length ? upcoming.map(match => fixtureLine(match)).join('') : empty('Add a fixture to begin scheduling matches.'), '<a class="text-link" href="#fixtures">All fixtures</a>')}
    ${panel('Team standings', table(true), '<a class="text-link" href="#standings">Full table</a>')}</div>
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
  const filters = { all: 'All fixtures', scheduled: 'Scheduled', draft: 'Drafts', final: 'Final' };
  const matches = sortedFixtures().filter(match => ({
    all: true, scheduled: !match.report && !match.draft, draft: !!match.draft, final: !!match.report,
  })[fixtureFilter]);
  return subhead('Fixtures', 'Schedule matches, then record and confirm results.', entry('fixture', '+ Schedule match', 'primary')) +
    `<div class="filter-bar" role="group" aria-label="Fixture status">${Object.entries(filters).map(([key, text]) => `<button class="button" type="button" data-action="filter" data-id="${key}" aria-pressed="${key === fixtureFilter}">${text}</button>`).join('')}</div>
    ${panel(filters[fixtureFilter], matches.length ? matches.map(match => fixtureLine(match, true)).join('') : empty('There are no fixtures in this view.'))}`;
}

function standingsPage() {
  const { win, draw, loss } = state.rules;
  return subhead('Standings', 'League table calculated from confirmed results.') +
    panel('Team table', table(), '<a class="text-link" href="#settings">Scoring rules</a>',
      `${win} for a win · ${draw} for a draw · ${loss} for a loss · Goal difference, then goals scored`);
}

function awardsPage(key = 'attack') {
  const selected = Object.hasOwn(categories, key) ? key : 'attack';
  const category = categories[selected];
  const rows = leaderboard(state, selected);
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
  const weights = keys => keys.map(key => label(ruleLabels[key], `<input name="${key}" type="number" min="-100" max="100" required value="${state.rules[key]}">`)).join('');
  return subhead('Scoring rules', 'Choose how many points each result and player action earns.') +
    `<form class="panel settings-form" data-form="settings"><div class="panel-head"><h2>Tournament settings</h2></div><div class="settings-body">
    ${label('Tournament name', `<input name="name" required maxlength="80" value="${esc(state.name)}">`)}
    <div class="settings-grid"><h3>Team points</h3>${weights(['win', 'draw', 'loss'])}<h3>Player points</h3>${weights(Object.keys(statLabels))}</div>
    <p class="help danger-zone">Penalty saves use their own weight. Enter them in the penalty saves column. Saving these rules recalculates all confirmed results.</p>
    <p class="error" role="alert"></p><button class="button primary">Save scoring rules</button></div></form>
    ${state.sample ? panel('Sample tournament', '<p class="empty">Start a blank tournament when your real roster is ready.</p>', entry('start-real', 'Start your tournament', 'small')) : ''}`;
}

function render() {
  const [section, type] = location.hash.slice(1).split('/');
  const route = Object.hasOwn(pages, section) ? section : 'overview';
  const content = { overview: overviewPage, teams: teamsPage, fixtures: fixturesPage, standings: standingsPage, awards: awardsPage, settings: settingsPage };
  document.querySelector('#page-title').textContent = pages[route];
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
const options = (teams, selected) => `<option value="">Select a team</option>${teams.map(club =>
  `<option value="${esc(club.id)}"${club.id === selected ? ' selected' : ''}>${esc(club.name)}</option>`).join('')}`;

function fixtureDialog(id) {
  const match = state.fixtures.find(item => item.id === id);
  if (state.teams.length < 2) {
    modal('Schedule a match', 'message', '<p>Add at least two teams before scheduling a fixture.</p>', '<a class="button primary" href="#teams">Go to teams</a>');
    return;
  }
  const teamsLocked = !!(match?.report || match?.draft);
  const selection = (name, value) => `<select name="${name}" required ${teamsLocked ? 'disabled' : ''}>${options(state.teams, value)}</select>`;
  modal(match ? 'Edit fixture' : 'Schedule a match', 'fixture', `<div class="form-grid">
    ${label('Home team', selection('home', match?.home))}
    ${label('Away team', selection('away', match?.away))}
    ${label('Kickoff', `<input type="datetime-local" name="kickoff" required value="${esc(match?.kickoff)}">`)}
    ${label('Duration in minutes', `<input type="number" name="duration" min="1" max="600" value="${match?.duration ?? 60}" required>`)}
    ${label('Pitch or venue', `<input name="pitch" required maxlength="80" value="${esc(match?.pitch)}" placeholder="Pitch 1">`, 'full')}
    </div>`, (match && !match.report ? entry('delete-fixture', 'Remove fixture', 'danger', id) : '') + saveButton(match ? 'Save fixture' : 'Schedule match'), { id });
}

function reportTable(club, report) {
  const players = state.players.filter(player => player.teamId === club.id);
  return `<section class="report-team"><h3>${esc(club.name)}</h3>${players.length ? `<div class="table-scroll" tabindex="0" aria-label="${esc(club.name)} player stats"><table class="report-table">
    <thead><tr>${headerCell('Played')}${headerCell('Player')}${Object.values(statLabels).map(text => headerCell(text, true)).join('')}</tr></thead>
    <tbody>${players.map(player => {
      const stats = report.players[player.id];
      return `<tr data-player="${player.id}"><td><input type="checkbox" name="played-${player.id}" aria-label="${esc(player.name)} played" ${stats ? 'checked' : ''}></td>
        ${cell(esc(player.number ? '#' + player.number + ' ' + player.name : player.name))}
        ${Object.entries(statLabels).map(([key, text]) => `<td class="numeric"><input type="number" min="0" max="999" data-stat="${key}" value="${stats?.[key] ?? ''}" placeholder="—" ${stats ? '' : 'disabled'} aria-label="${esc(player.name + ' · ' + text)}"></td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>` : '<p class="help">This team has no registered players yet.</p>'}</section>`;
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
  modal('Match report', 'report', `<p class="help">Mark every player who appeared. Enter 0 for a tracked stat with no actions. Leave untracked stats blank.</p>
    <div class="form-grid">${score(home, 'homeGoals')}${score(away, 'awayGoals')}</div>
    ${reportTable(home, report)}${reportTable(away, report)}${reportHistory(match)}`,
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
    label('Tournament name', '<input name="name" maxlength="80" required value="My Tournament">'),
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
  formError(form, '');
  const buttons = [...form.querySelectorAll('button[type="submit"], button:not([type])')].filter(button => !button.disabled);
  buttons.forEach(button => { button.disabled = true; });
  try {
    const response = await fetch('/api/tournament', {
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
    buttons.forEach(button => { button.disabled = false; });
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['team,player,number\r\nNorthside FC,Example Player,9\r\n'], { type: 'text/csv' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'touchline-roster-template.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function handleClick(event) {
  const button = event.target.closest('[data-action]');
  if (dialog.open && event.target.closest('a[href^="#"]')) dialog.close();
  if (!button || !state || saving) return;
  const { action, id } = button.dataset;
  const actions = {
    close: () => dialog.close(),
    fixture: () => fixtureDialog(id),
    report: () => reportDialog(id),
    team: () => teamDialog(id),
    player: () => playerDialog(id),
    'edit-player': () => playerDialog(state.players.find(player => player.id === id).teamId, id),
    'start-real': realDialog,
    import: importDialog,
    template: downloadTemplate,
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
  if (control.matches('input[name^="played-"]')) {
    for (const input of control.closest('tr').querySelectorAll('[data-stat]')) input.disabled = !control.checked;
    return;
  }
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
    if (!row.querySelector('[type="checkbox"]').checked) continue;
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
        home: values.home ?? previous?.home, away: values.away ?? previous?.away,
        kickoff: values.kickoff, duration: Number(values.duration), pitch: values.pitch.trim() };
      if (candidate.home === candidate.away) throw new Error('Choose two different teams.');
      if (!candidate.pitch) throw new Error('Enter a pitch or venue.');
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
    const response = await fetch('/api/tournament');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The tournament could not be loaded.');
    state = result.state ?? sampleTournament();
    revision = result.revision;
    render();
  } catch (error) {
    main.innerHTML = `<section class="panel"><div class="panel-head"><h1>Could not open Touchline</h1></div><p class="empty">${esc(error.message)} Reload the page to try again.</p></section>`;
  }
}

document.addEventListener('click', handleClick);
document.addEventListener('change', handleChange);
document.addEventListener('submit', handleSubmit);
dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
window.addEventListener('hashchange', () => {
  if (!state) return;
  render();
  main.focus();
});
load();
