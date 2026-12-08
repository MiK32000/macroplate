import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createLookup } from './lookup.js';
import { authRouter, requireAuth } from './routes/auth.js';
import { legacyRouter } from './routes/legacy.js';
import { lookupRouter } from './routes/lookup.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
// The on-device text reader that reads nutrition labels from photos (tesseract.js): its script, its WebAssembly core and the English data.
const TESS = {
  dist: path.join(ROOT, 'node_modules', 'tesseract.js', 'dist'),
  core: path.join(ROOT, 'node_modules', 'tesseract.js-core'),
  lang: path.join(ROOT, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int'),
};

/**
 * The pages that draw the 3D plate (the home page and the app) each need one inline
 * <script type="importmap"> (it maps `three` to a local file). Instead of allowing all inline
 * scripts, allow exactly those blocks by their SHA-256 hashes, found by reading every page.
 */
export function importMapHashes(dir = PUBLIC_DIR) {
  const hashes = new Set();
  const pages = fs.readdirSync(dir, { recursive: true }).filter((file) => String(file).endsWith('.html'));
  for (const page of pages) {
    const html = fs.readFileSync(path.join(dir, String(page)), 'utf8');
    for (const match of html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)) {
      hashes.add(`'sha256-${crypto.createHash('sha256').update(match[1]).digest('base64')}'`);
    }
  }
  return [...hashes];
}

function buildCsp({ wasm = false } = {}) {
  return [
    "default-src 'self'",
    `script-src 'self' ${wasm ? "'wasm-unsafe-eval' " : ''}${importMapHashes().join(' ')}`.trim(),
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function createApp({
  db, pepper, bcryptRounds = 12, cookieSecure = false, limits = {},
  lookup = createLookup({ apiKey: process.env.FDC_API_KEY || 'DEMO_KEY' }),
}) {
  const ctx = { db, pepper, bcryptRounds, cookieSecure, limits, lookup };
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);

  const csp = buildCsp();
  // Only the text reader's own files may compile WebAssembly (its worker); no page can.
  const readerCsp = buildCsp({ wasm: true });
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      // The microphone is allowed for this site only (voice input); camera and location stay off.
      'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
    });
    next();
  });

  // ---- API -------------------------------------------------------------
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      // CSRF defence in depth on top of SameSite=Lax cookies: same-origin only, JSON only.
      const origin = req.get('origin');
      if (origin) {
        let host = null;
        try { host = new URL(origin).host; } catch { /* fall through */ }
        if (host !== req.get('host')) return res.status(403).json({ error: 'Cross-site request blocked.' });
      }
      if (!(req.get('content-type') || '').startsWith('application/json')) {
        return res.status(415).json({ error: 'Expected JSON.' });
      }
    }
    next();
  });
  app.use('/api', express.json({ limit: '20kb' }));
  app.use('/api/auth', authRouter(ctx));
  // The server has no routes for meals, plans, calendar or settings: that data stays on the user's devices.
  app.use('/api/lookup', requireAuth(ctx), lookupRouter(ctx));
  app.use('/api/legacy', requireAuth(ctx), legacyRouter(ctx));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // ---- Static files ----------------------------------------------------
  // Only the two Three.js folders the page needs are exposed, not the whole package.
  app.use('/vendor/three/build', express.static(path.join(THREE_DIR, 'build'), { maxAge: '1d', index: false }));
  app.use('/vendor/three/examples/jsm', express.static(path.join(THREE_DIR, 'examples', 'jsm'), { maxAge: '1d', index: false }));
  // The label reader. It runs in a worker on the person's own device, so a photo is never uploaded.
  const reader = (dir) => express.static(dir, { maxAge: '1d', index: false, dotfiles: 'deny' });
  app.use('/vendor/tesseract', (req, res, next) => { res.set('Content-Security-Policy', readerCsp); next(); });
  app.use('/vendor/tesseract/dist', reader(TESS.dist));
  app.use('/vendor/tesseract/core', reader(TESS.core));
  app.use('/vendor/tesseract/lang', reader(TESS.lang));
  app.use(express.static(PUBLIC_DIR));

  // ---- Errors ----------------------------------------------------------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    // Errors we raised on purpose (HttpError) carry a message that is safe to show, whatever the status.
    if (status >= 500 && !err.expose) console.error(err);
    const message = err.expose ? err.message : status < 500 ? 'Bad request.' : 'Something went wrong.';
    res.status(status).json({ error: message });
  });

  // Housekeeping: drop expired sessions now and hourly.
  const purge = () => db.run('DELETE FROM sessions WHERE expires_at < ?', [Date.now()])
    .catch((err) => console.error('Session cleanup failed:', err.message));
  purge();
  setInterval(purge, 60 * 60_000).unref();

  return app;
}
