import { Router } from 'express';

// One-time move of personal data from the server to the user's device.
//
// Older versions stored food logs, planned meals, settings and the display name in this database.
// Personal data now lives only on the user's own devices, so the first time someone signs in on a
// device after the change, the app copies what is here into that device (GET) and then asks for it
// to be erased from the server (DELETE). Databases created by the current version never had these
// tables, so for them both calls are no-ops.

const attempt = async (work, fallback) => {
  try { return await work(); } catch { return fallback; } // the table does not exist in newer databases
};
const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };

export function legacyRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const id = req.user.id;
    const user = await db.get('SELECT display_name FROM users WHERE id = ?', [id]);
    const foods = await attempt(() => db.all(
      `SELECT id, name, category, color, variant, grams, calories, protein, carbs, fat, eaten_at, created_at
       FROM food_logs WHERE user_id = ? ORDER BY eaten_at, id`, [id]), []);
    const meals = await attempt(() => db.all(
      'SELECT id, name, scheduled_at, items, created_at FROM planned_meals WHERE user_id = ? ORDER BY scheduled_at, id', [id]), []);
    const settings = await attempt(() => db.get('SELECT data FROM user_settings WHERE user_id = ?', [id]), undefined);
    const displayName = user?.display_name ?? '';

    if (!displayName && !foods.length && !meals.length && !settings) return res.json({ empty: true });
    res.json({
      empty: false,
      displayName,
      foods: foods.map((f) => ({
        id: f.id, name: f.name, category: f.category, color: f.color, variant: f.variant, grams: f.grams,
        calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, eatenAt: f.eaten_at, createdAt: f.created_at,
      })),
      meals: meals.map((m) => ({
        id: m.id, name: m.name, scheduledAt: m.scheduled_at, items: parse(m.items) ?? [], createdAt: m.created_at,
      })),
      settings: settings ? parse(settings.data) : null,
    });
  });

  router.delete('/', async (req, res) => {
    const id = req.user.id;
    for (const table of ['food_logs', 'planned_meals', 'user_settings']) {
      await attempt(() => db.run(`DELETE FROM ${table} WHERE user_id = ?`, [id])); // fixed names, never user input
    }
    await db.run("UPDATE users SET display_name = '' WHERE id = ?", [id]);
    res.json({ ok: true });
  });

  return router;
}
