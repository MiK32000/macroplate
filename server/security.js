import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

/**
 * Secret used to hash e-mail addresses (HMAC-SHA256). It lives outside the
 * database so a stolen database file alone cannot be used to test guesses
 * against the stored e-mail hashes. Set EMAIL_PEPPER to supply your own;
 * otherwise one is generated once into data/secrets.json.
 *
 * Losing this secret means nobody can sign in (their e-mail hashes would no
 * longer match), so back it up with the database.
 */
export function loadPepper(dataDir) {
  if (process.env.EMAIL_PEPPER) return process.env.EMAIL_PEPPER;
  const file = path.join(dataDir, 'secrets.json');
  if (fs.existsSync(file)) {
    const { emailPepper } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof emailPepper !== 'string' || emailPepper.length < 32) {
      throw new Error(`${file} is present but has no valid emailPepper. Refusing to generate a new one (it would lock everyone out).`);
    }
    return emailPepper;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const emailPepper = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, JSON.stringify({ emailPepper }, null, 2), { mode: 0o600 });
  return emailPepper;
}

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export const normalizeEmail = (email) => email.trim().toLowerCase();

/** Deterministic, one-way hash of the e-mail so we can look an account up without storing the address. */
export const hashEmail = (email, pepper) =>
  crypto.createHmac('sha256', pepper).update(normalizeEmail(email)).digest('hex');

/** bcrypt adds a random salt per password and embeds it in the hash. */
export const hashPassword = (password, rounds) => bcrypt.hash(password, rounds);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

/** The cookie holds a random token; the database only holds its SHA-256, so a leaked DB cannot be replayed. */
export function newSessionToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: sha256(token) };
}

/** Tiny in-memory fixed-window limiter. `check` returns 0 when allowed, else seconds until retry. */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, Math.min(windowMs, 60_000));
  sweeper.unref();

  return {
    check(key) {
      const now = Date.now();
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      return entry.count <= max ? 0 : Math.ceil((entry.resetAt - now) / 1000);
    },
    clear(key) {
      hits.delete(key);
    },
  };
}
