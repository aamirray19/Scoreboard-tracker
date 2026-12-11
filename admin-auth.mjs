import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const sessionSeconds = 8 * 60 * 60;
const lockSeconds = 15 * 60;
const maxAttempts = 10;
const cookieName = 'cpl_admin';
const nowSeconds = () => Math.floor(Date.now() / 1000);
const digest = (value, secret) => createHmac('sha256', secret).update(value).digest('hex');

export function hashAdminPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

export function adminConfig(env = process.env) {
  return { username: env.CPL_ADMIN_USERNAME?.trim(), passwordHash: env.CPL_ADMIN_PASSWORD_HASH?.trim() };
}

function configured(config) {
  return Boolean(config.username && /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(config.passwordHash));
}

function sessionHash(request, config) {
  if (!configured(config)) return null;
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)cpl_admin=([a-zA-Z0-9_-]{43})(?=;|$)/)?.[1];
  return token ? digest('session:' + token, config.passwordHash) : null;
}

export async function isAdmin(request, store, config) {
  const hash = sessionHash(request, config);
  return Boolean(hash && await store.getSession(hash, nowSeconds()));
}

function sessionCookie(request, token, age) {
  const secure = new URL(request.url).protocol === 'https:';
  return cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : '');
}

export async function signIn(request, store, config, credentials) {
  if (!configured(config)) return { status: 503, error: 'Admin sign-in is not configured.' };
  const { username, password } = credentials ?? {};
  if (typeof username !== 'string' || username.length > 80 || typeof password !== 'string' || password.length > 256) {
    return { status: 400, error: 'Enter a valid username and password.' };
  }
  const now = nowSeconds();
  const ip = config.clientIp ?? 'loopback';
  const key = digest('attempt:' + ip, config.passwordHash);
  if (await store.countLoginAttempt(key, now, now + lockSeconds) > maxAttempts) {
    return { status: 429, error: 'Too many sign-in attempts. Try again in 15 minutes.' };
  }
  const [salt, expected] = config.passwordHash.split(':');
  const supplied = await derive(password, salt, 64);
  if (!timingSafeEqual(supplied, Buffer.from(expected, 'hex')) || username !== config.username) {
    return { status: 401, error: 'Username or password is incorrect.' };
  }
  const token = randomBytes(32).toString('base64url');
  await store.createSession(digest('session:' + token, config.passwordHash), now + sessionSeconds, now);
  await store.clearLoginAttempts(key);
  return { status: 200, cookie: sessionCookie(request, token, sessionSeconds) };
}

export async function signOut(request, store, config) {
  const hash = sessionHash(request, config);
  if (hash) await store.deleteSession(hash);
  return sessionCookie(request, '', 0);
}
