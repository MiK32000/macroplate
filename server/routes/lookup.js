import { Router } from 'express';
import { createRateLimiter } from '../security.js';
import { HttpError } from '../validate.js';

/** Keeps letters, digits and the punctuation food names use; everything else becomes a space. */
function cleanQuery(value, label) {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required.`);
  const clean = value.replace(/[^\p{L}\p{N}\s'&.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length < 2) throw new HttpError(400, `${label} must be at least 2 characters.`);
  if (clean.length > 80) throw new HttpError(400, `${label} must be 80 characters or fewer.`);
  return clean;
}

/** Food / restaurant search. Mounted under requireAuth; the API key never leaves the server. */
export function lookupRouter({ lookup }) {
  const router = Router();
  const perUser = createRateLimiter({ windowMs: 60_000, max: 40 });

  router.use((req, res, next) => {
    const wait = perUser.check(`lookup:${req.user.id}`);
    if (wait) {
      res.set('Retry-After', String(wait));
      throw new HttpError(429, 'Too many searches. Wait a moment and try again.');
    }
    next();
  });

  router.get('/', async (req, res) => {
    const q = cleanQuery(req.query.q, 'Search');
    const brand = req.query.brand ? cleanQuery(req.query.brand, 'Restaurant') : null;
    res.json({ results: await lookup.search(q, { brand }), source: lookup.source });
  });

  router.get('/portions/:fdcId', async (req, res) => {
    const id = Number(req.params.fdcId);
    if (!Number.isInteger(id) || id < 1 || id > 1_000_000_000) throw new HttpError(400, 'Invalid food id.');
    res.json({ portions: await lookup.portions(id) });
  });

  return router;
}
