import { readFileSync } from 'node:fs';

const files = {
  '/': ['text/html', 'index.html'],
  '/style.css': ['text/css', 'style.css'],
  '/app.mjs': ['text/javascript', 'app.mjs'],
  '/tournament.mjs': ['text/javascript', 'tournament.mjs'],
  '/demo.mjs': ['text/javascript', 'demo.mjs'],
};

export const assets = Object.fromEntries(Object.entries(files).map(([route, [type, file]]) => [
  route, [type + '; charset=utf-8', readFileSync(new URL('public/' + file, import.meta.url), 'utf8')],
]));
