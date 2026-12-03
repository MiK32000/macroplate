import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createRateLimiter, hashEmail, hashPassword, newSessionToken, sha256, verifyPassword,
} from '../security.js';
import { isUniqueViolation } from '../db.js';
import { HttpError, isObject } from '../validate.js';

const COOKIE = 'sid';
const SESSION_MS = 14 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function authRouter(ctx) {
  const { db, pepper, bcryptRounds } = ctx;
  const router = Router();

  const limits = { loginPerIp: 30, loginPerAccount: 8, registerPerHour: 10, ...ctx.limits };
  const loginByIp = createRateLimiter({ windowMs: 15 * 60_000, max: limits.loginPerIp });
  const loginByAccount = createRateLimiter({ windowMs: 15 * 60_000, max: limits.loginPerAccount });
  const registerByIp = createRateLimiter({ windowMs: 60 * 60_000, max: limits.registerPerHour });

  // Used so "unknown e-mail" costs the same time as "wrong password".
  let dummyHash;
  const getDummyHash = () => (dummyHash ??= hashPassword(crypto.randomBytes(12).toString('hex'), bcryptRounds));

  const cookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'lax',
    secure: ctx.cookieSecure || req.secure,
    path: '/',
  });

  async function startSession(req, res, userId) {
    const { token, tokenHash } = newSessionToken();
    const now = Date.now();
    await db.run('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?', [userId, now]);
    await db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      [tokenHash, userId, now, now + SESSION_MS]);
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
  }

  /** Only the e-mail and password are read; anything else in the request (such as a name) is ignored, never stored. */
  function parseCredentials(body, { signingUp }) {
    if (!isObject(body)) throw new HttpError(400, 'Invalid request.');
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    const password = body.password;
    if (typeof password !== 'string') throw new HttpError(400, 'Enter your password.');
    if (signingUp) {
      // bcrypt only reads the first 72 bytes, so refuse anything longer instead of silently truncating.
      const bytes = Buffer.byteLength(password, 'utf8');
      if (bytes < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
      if (bytes > 72) throw new HttpError(400, 'Password must be 72 bytes or fewer.');
    }
    return { email, password };
  }

  router.post('/register', async (req, res) => {
    const wait = registerByIp.check(req.ip);
    if (wait) {
      res.set('Retry-After', String(wait));
      throw new HttpError(429, 'Too many sign-ups from this network. Try again later.');
    }
    const { email, password } = parseCredentials(req.body, { signingUp: true });
    const emailHash = hashEmail(email, pepper);

    if (await db.get('SELECT 1 FROM users WHERE email_hash = ?', [emailHash])) {
      throw new HttpError(409, 'An account with that email already exists.');
    }
    const passwordHash = await hashPassword(password, bcryptRounds);
    // A random id (not derived from the e-mail) that devices use to label this account's local data.
    const accountId = crypto.randomUUID();
    let userId;
    try {
      const row = await db.get(
        "INSERT INTO users (email_hash, password_hash, display_name, public_id, created_at) VALUES (?, ?, '', ?, ?) RETURNING id",
        [emailHash, passwordHash, accountId, Date.now()],
      );
      userId = row.id;
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'An account with that email already exists.');
      throw err;
    }
    await startSession(req, res, userId);
    res.status(201).json({ user: { accountId } });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = parseCredentials(req.body, { signingUp: false });
    const emailHash = hashEmail(email, pepper);

    const wait = loginByIp.check(req.ip) || loginByAccount.check(emailHash);
    if (wait) {
      res.set('Retry-After', String(wait));
      throw new HttpError(429, `Too many attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);
    }

    const user = await db.get('SELECT id, password_hash, public_id FROM users WHERE email_hash = ?', [emailHash]);
    const matches = await verifyPassword(password, user ? user.password_hash : await getDummyHash());
    if (!user || !matches) throw new HttpError(401, 'Incorrect email or password.');

    loginByAccount.clear(emailHash);
    await startSession(req, res, user.id);
    res.json({ user: { accountId: user.public_id } });
  });

  router.post('/logout', async (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
    res.clearCookie(COOKIE, cookieOptions(req));
    res.json({ ok: true });
  });

  router.get('/me', requireAuth(ctx), (req, res) => {
    res.json({ user: { accountId: req.user.accountId } });
  });

  return router;
}

/** Resolves the session cookie to a user (or answers 401). Everything user-specific hangs off req.user.id. */
export function requireAuth(ctx) {
  const { db } = ctx;
  return async (req, res, next) => {
    const token = readCookie(req, COOKIE);
    const row = token
      ? await db.get(`
          SELECT u.id, u.public_id
          FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND s.expires_at > ?`, [sha256(token), Date.now()])
      : null;
    if (!row) {
      if (token) res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: ctx.cookieSecure || req.secure, path: '/' });
      return res.status(401).json({ error: 'Please sign in.' });
    }
    req.user = { id: row.id, accountId: row.public_id };
    next();
  };
}
