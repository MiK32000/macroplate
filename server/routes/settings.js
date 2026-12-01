import { Router } from 'express';
import { defaultSettings, loadSettings, parseSettings } from '../settings.js';

/** Per-user settings. Mounted under requireAuth, and always keyed by req.user.id. */
export function settingsRouter({ db }) {
  const router = Router();

  router.get('/', (req, res) => {
    const row = db.prepare('SELECT data FROM user_settings WHERE user_id = ?').get(req.user.id);
    res.json({ settings: row ? loadSettings(row.data) : defaultSettings() });
  });

  router.put('/', (req, res) => {
    const settings = parseSettings(req.body);
    db.prepare(`INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
      .run(req.user.id, JSON.stringify(settings), Date.now());
    res.json({ settings });
  });

  return router;
}
