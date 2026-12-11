import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { hashAdminPassword } from '../admin-auth.mjs';

const username = 'admin';
const password = randomBytes(24).toString('base64url');
const lines = ['CPL_ADMIN_USERNAME=' + username, 'CPL_ADMIN_PASSWORD_HASH=' + hashAdminPassword(password)];
try {
  writeFileSync(new URL('../.env.local', import.meta.url), lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ username, password }));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'An admin configuration already exists in .env.local.' : 'The admin configuration could not be written.');
  process.exitCode = 1;
}
