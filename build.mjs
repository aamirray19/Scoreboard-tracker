import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { assets } from './assets.mjs';

mkdirSync('dist/server', { recursive: true });
mkdirSync('dist/.openai', { recursive: true });
const model = readFileSync('public/tournament.mjs', 'utf8');
const service = readFileSync('service.mjs', 'utf8').split('\n').slice(1).join('\n');
writeFileSync('dist/server/index.js', model + '\n' + service + '\nexport default serve(' + JSON.stringify(assets) + ');\n');
copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json');
