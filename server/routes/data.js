import { Router } from 'express';
import {
  HttpError, isObject, parseFood, sumMacros, text, timestamp,
} from '../validate.js';
import { lookupRouter } from './lookup.js';
import { settingsRouter } from './settings.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads ?start=&end= (epoch ms) and checks they describe a sane window. */
function windowParams(req, maxDays) {
  const start = Number(req.query.start);
  const end = Number(req.query.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start || end - start > maxDays * DAY_MS) {
    throw new HttpError(400, 'Invalid date range.');
  }
  return { start, end };
}

/** Day buckets use the viewer's time zone, so a 11 pm snack lands on the day it was eaten. */
function dayFormatter(value) {
  let timeZone = typeof value === 'string' ? value : 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
  } catch {
    timeZone = 'UTC';
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
}

const foodDto = (r) => ({
  id: r.id,
  name: r.name,
  category: r.category,
  color: r.color,
  variant: r.variant,
  grams: r.grams,
  calories: r.calories,
  protein: r.protein,
  carbs: r.carbs,
  fat: r.fat,
  eatenAt: r.eaten_at,
});

const mealDto = (r) => {
  const items = JSON.parse(r.items);
  return { id: r.id, name: r.name, scheduledAt: r.scheduled_at, items, totals: sumMacros(items) };
};

function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid id.');
  return id;
}

/**
 * Every statement below filters on `user_id = req.user.id` (set by requireAuth),
 * so a signed-in user can only ever read or change their own rows.
 */
export function dataRouter({ db, lookup }) {
  const router = Router();
  router.use('/settings', settingsRouter({ db }));
  router.use('/lookup', lookupRouter({ lookup }));

  // Per-day totals for the calendar: { "2026-12-01": { calories, protein, carbs, fat, count, planned, plannedCalories } }
  router.get('/calendar', async (req, res) => {
    const { start, end } = windowParams(req, 400);
    const fmt = dayFormatter(req.query.tz);
    const days = {};
    const bucket = (ts) => (days[fmt.format(ts)] ??= {
      calories: 0, protein: 0, carbs: 0, fat: 0, count: 0, planned: 0, plannedCalories: 0,
    });

    const eaten = await db.all(
      'SELECT eaten_at, calories, protein, carbs, fat FROM food_logs WHERE user_id = ? AND eaten_at >= ? AND eaten_at < ?',
      [req.user.id, start, end],
    );
    for (const r of eaten) {
      const d = bucket(r.eaten_at);
      d.calories += r.calories;
      d.protein += r.protein;
      d.carbs += r.carbs;
      d.fat += r.fat;
      d.count += 1;
    }

    const planned = await db.all(
      'SELECT scheduled_at, items FROM planned_meals WHERE user_id = ? AND scheduled_at >= ? AND scheduled_at < ?',
      [req.user.id, start, end],
    );
    for (const r of planned) {
      const d = bucket(r.scheduled_at);
      d.planned += 1;
      d.plannedCalories += sumMacros(JSON.parse(r.items)).calories;
    }

    for (const d of Object.values(days)) {
      for (const key of ['calories', 'protein', 'carbs', 'fat', 'plannedCalories']) d[key] = Math.round(d[key] * 10) / 10;
    }
    res.json({ days });
  });

  // Everything for one day (or any window up to 2 days): foods eaten and meals planned in it.
  router.get('/day', async (req, res) => {
    const { start, end } = windowParams(req, 2);
    const eaten = (await db.all(
      'SELECT * FROM food_logs WHERE user_id = ? AND eaten_at >= ? AND eaten_at < ? ORDER BY eaten_at ASC, id ASC',
      [req.user.id, start, end],
    )).map(foodDto);
    const planned = (await db.all(
      'SELECT * FROM planned_meals WHERE user_id = ? AND scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at ASC, id ASC',
      [req.user.id, start, end],
    )).map(mealDto);
    res.json({ eaten, totals: sumMacros(eaten), planned });
  });

  // What the home screen needs in one request: today's foods, or else the next planned meal.
  router.get('/plate', async (req, res) => {
    const start = Number(req.query.start);
    const end = Number(req.query.end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start || end - start > 2 * DAY_MS) {
      throw new HttpError(400, 'Invalid day range.');
    }
    const now = Date.now();

    const eaten = (await db.all(
      'SELECT * FROM food_logs WHERE user_id = ? AND eaten_at >= ? AND eaten_at < ? ORDER BY eaten_at ASC, id ASC',
      [req.user.id, start, end],
    )).map(foodDto);

    const upcoming = (await db.all(
      'SELECT * FROM planned_meals WHERE user_id = ? AND scheduled_at >= ? ORDER BY scheduled_at ASC, id ASC LIMIT 10',
      [req.user.id, now],
    )).map(mealDto);

    const mode = eaten.length ? 'eaten' : upcoming.length ? 'planned' : 'empty';
    res.json({
      now,
      mode,
      eaten,
      totals: sumMacros(eaten),
      next: upcoming[0] ?? null,
      upcoming,
    });
  });

  router.post('/foods', async (req, res) => {
    if (!isObject(req.body)) throw new HttpError(400, 'Invalid food.');
    const food = parseFood(req.body);
    const now = Date.now();
    const eatenAt = req.body.eatenAt === undefined ? now : timestamp(req.body.eatenAt, 'Time');
    if (eatenAt > now + 10 * 60_000) throw new HttpError(400, 'That time is in the future. Plan it as a meal instead.');
    if (eatenAt < now - 366 * DAY_MS) throw new HttpError(400, 'That time is too far in the past.');

    const row = await db.get(
      `INSERT INTO food_logs
        (user_id, name, category, color, variant, grams, calories, protein, carbs, fat, eaten_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [req.user.id, food.name, food.category, food.color, food.variant, food.grams,
        food.calories, food.protein, food.carbs, food.fat, eatenAt, now],
    );
    res.status(201).json({ food: { id: row.id, ...food, eatenAt } });
  });

  router.delete('/foods/:id', async (req, res) => {
    const { changes } = await db.run('DELETE FROM food_logs WHERE id = ? AND user_id = ?', [idParam(req), req.user.id]);
    if (!changes) throw new HttpError(404, 'Not found.');
    res.json({ ok: true });
  });

  router.post('/meals', async (req, res) => {
    if (!isObject(req.body)) throw new HttpError(400, 'Invalid meal.');
    const name = text(req.body.name, 'Meal name', { max: 60 });
    const scheduledAt = timestamp(req.body.scheduledAt, 'Time');
    const now = Date.now();
    if (scheduledAt < now - 5 * 60_000) throw new HttpError(400, 'Pick a time in the future.');
    if (scheduledAt > now + 366 * DAY_MS) throw new HttpError(400, 'That time is too far away.');

    const rawItems = req.body.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1) throw new HttpError(400, 'Add at least one food to the meal.');
    if (rawItems.length > 20) throw new HttpError(400, 'A meal can have at most 20 foods.');
    const items = rawItems.map(parseFood);

    const row = await db.get(
      'INSERT INTO planned_meals (user_id, name, scheduled_at, items, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [req.user.id, name, scheduledAt, JSON.stringify(items), now],
    );
    res.status(201).json({ meal: { id: row.id, name, scheduledAt, items, totals: sumMacros(items) } });
  });

  // The same meal repeated over a span of days: the client works out the times (in the user's
  // time zone) and the server stores one planned meal per time.
  router.post('/meals/bulk', async (req, res) => {
    if (!isObject(req.body)) throw new HttpError(400, 'Invalid meal plan.');
    const name = text(req.body.name, 'Meal name', { max: 60 });
    const now = Date.now();
    const times = req.body.times;
    if (!Array.isArray(times) || times.length < 1) throw new HttpError(400, 'Pick at least one day.');
    if (times.length > 200) throw new HttpError(400, 'A plan can have at most 200 meals.');
    for (const t of times) {
      timestamp(t, 'Time');
      if (t < now - 5 * 60_000) throw new HttpError(400, 'Every meal must be in the future.');
      if (t > now + 366 * DAY_MS) throw new HttpError(400, 'That time is too far away.');
    }
    const rawItems = req.body.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1) throw new HttpError(400, 'Add at least one food to the meal.');
    if (rawItems.length > 20) throw new HttpError(400, 'A meal can have at most 20 foods.');
    const items = JSON.stringify(rawItems.map(parseFood));

    // One multi-row INSERT is a single statement, so either every meal is saved or none is.
    const rows = times.map(() => '(?, ?, ?, ?, ?)').join(', ');
    await db.run(
      `INSERT INTO planned_meals (user_id, name, scheduled_at, items, created_at) VALUES ${rows}`,
      times.flatMap((t) => [req.user.id, name, t, items, now]),
    );
    res.status(201).json({ created: times.length });
  });

  router.delete('/meals/:id', async (req, res) => {
    const { changes } = await db.run('DELETE FROM planned_meals WHERE id = ? AND user_id = ?', [idParam(req), req.user.id]);
    if (!changes) throw new HttpError(404, 'Not found.');
    res.json({ ok: true });
  });

  return router;
}
