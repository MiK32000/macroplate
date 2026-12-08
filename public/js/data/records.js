import { CATEGORIES } from '../foods.js';
import { cleanMicros } from '../nutrients.js';
import { DataError, isObject } from './settings.js';

// The rules for meals and food logs, and the arithmetic behind the home plate and the calendar.
// All of it runs on the user's device. Plain module (no browser APIs) so it is easy to test.

// One list for the food pickers, the 3D models and the validation here, so a new kind of
// food can never be drawable but rejected when saved.
export { CATEGORIES };

const DAY_MS = 24 * 60 * 60 * 1000;
const bad = (message) => new DataError(message);

/* ---------------------------------------------------------------- fields */

export function text(value, label, { max = 80 } = {}) {
  if (typeof value !== 'string') throw bad(`${label} is required.`);
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!clean) throw bad(`${label} is required.`);
  if (clean.length > max) throw bad(`${label} must be ${max} characters or fewer.`);
  return clean;
}

export function number(value, label, { min = 0, max }) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw bad(`${label} must be a number.`);
  if (n < min || n > max) throw bad(`${label} must be between ${min} and ${max}.`);
  return Math.round(n * 10) / 10;
}

export function timestamp(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 8.64e15) throw bad(`${label} is not a valid time.`);
  return value;
}

/** Validates one food entry (used for logged foods and for items inside a planned meal). */
export function parseFood(body) {
  if (!isObject(body)) throw bad('Invalid food.');
  if (!CATEGORIES.includes(body.category)) throw bad('Pick a food type.');

  let color = null;
  if (body.color != null && body.color !== '') {
    if (typeof body.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(body.color)) throw bad('Invalid color.');
    color = body.color.toLowerCase();
  }
  let variant = null;
  if (body.variant != null && body.variant !== '') {
    if (typeof body.variant !== 'string' || !/^[a-z]{1,16}$/.test(body.variant)) throw bad('Invalid variant.');
    variant = body.variant;
  }
  const micros = cleanMicros(body.micros, (message) => { throw bad(message); });
  // How the amount was chosen ("2 slices", "1 cup"), shown next to the grams. Optional.
  let portion = null;
  if (body.portion != null && body.portion !== '') portion = text(body.portion, 'Portion', { max: 40 });
  return {
    name: text(body.name, 'Name'),
    category: body.category,
    color,
    variant,
    grams: number(body.grams, 'Grams', { min: 1, max: 5000 }),
    calories: number(body.calories, 'Calories', { min: 0, max: 10000 }),
    protein: number(body.protein, 'Protein', { min: 0, max: 1000 }),
    carbs: number(body.carbs, 'Carbs', { min: 0, max: 1000 }),
    fat: number(body.fat, 'Fat', { min: 0, max: 1000 }),
    ...(portion ? { portion } : {}),
    ...(micros ? { micros } : {}), // vitamins and minerals, only the ones known
  };
}

export function sumMacros(foods) {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const f of foods) {
    totals.calories += f.calories;
    totals.protein += f.protein;
    totals.carbs += f.carbs;
    totals.fat += f.fat;
  }
  for (const key of Object.keys(totals)) totals[key] = Math.round(totals[key] * 10) / 10;
  return totals;
}

/** A random id (version 4 UUID). Works on plain-HTTP pages too, unlike crypto.randomUUID(). */
export function newId(cryptoImpl = globalThis.crypto) {
  const b = cryptoImpl.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* --------------------------------------------------------------- records */

export function makeFood(body, now = Date.now()) {
  if (!isObject(body)) throw bad('Invalid food.');
  const food = parseFood(body);
  const eatenAt = body.eatenAt === undefined ? now : timestamp(body.eatenAt, 'Time');
  if (eatenAt > now + 10 * 60_000) throw bad('That time is in the future. Plan it as a meal instead.');
  if (eatenAt < now - 366 * DAY_MS) throw bad('That time is too far in the past.');
  return { id: newId(), ...food, eatenAt, createdAt: now };
}

function parseItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length < 1) throw bad('Add at least one food to the meal.');
  if (rawItems.length > 20) throw bad('A meal can have at most 20 foods.');
  return rawItems.map(parseFood);
}

export function makeMeal(body, now = Date.now()) {
  if (!isObject(body)) throw bad('Invalid meal.');
  const name = text(body.name, 'Meal name', { max: 60 });
  const scheduledAt = timestamp(body.scheduledAt, 'Time');
  if (scheduledAt < now - 5 * 60_000) throw bad('Pick a time in the future.');
  if (scheduledAt > now + 366 * DAY_MS) throw bad('That time is too far away.');
  return { id: newId(), name, scheduledAt, items: parseItems(body.items), createdAt: now };
}

/** The same meal repeated at several times: one record per time. */
export function makeMealSpan(body, now = Date.now()) {
  if (!isObject(body)) throw bad('Invalid meal plan.');
  const name = text(body.name, 'Meal name', { max: 60 });
  const times = body.times;
  if (!Array.isArray(times) || times.length < 1) throw bad('Pick at least one day.');
  if (times.length > 200) throw bad('A plan can have at most 200 meals.');
  for (const t of times) {
    timestamp(t, 'Time');
    if (t < now - 5 * 60_000) throw bad('Every meal must be in the future.');
    if (t > now + 366 * DAY_MS) throw bad('That time is too far away.');
  }
  const items = parseItems(body.items);
  return times.map((scheduledAt) => ({ id: newId(), name, scheduledAt, items, createdAt: now }));
}

/** One planned food as it would be if `factor` times as much were eaten (a portion like "2 slices" no longer applies). */
function scaleFood(item, factor) {
  const { portion, micros, ...rest } = item;
  return {
    ...rest,
    grams: Math.max(1, rest.grams * factor),
    calories: rest.calories * factor,
    protein: rest.protein * factor,
    carbs: rest.carbs * factor,
    fat: rest.fat * factor,
    ...(micros ? { micros: Object.fromEntries(Object.entries(micros).map(([key, value]) => [key, value * factor])) } : {}),
  };
}

/**
 * One food of a planned meal, eaten: returns the logged food (`food`, eaten at `eatenAt`) and the foods still
 * planned (`remaining`). `item` is the food's place in the meal. `calories` is how much of it was really eaten:
 * when it differs from the plan, the food's grams, macros and vitamins are scaled in proportion.
 */
export function takeMealItem(meal, { item: index, eatenAt, calories } = {}, now = Date.now()) {
  if (!isObject(meal) || !Array.isArray(meal.items) || !meal.items.length) throw bad('That meal has no foods.');
  if (!Number.isInteger(index) || index < 0 || index >= meal.items.length) throw bad('Pick which food you ate.');
  const time = timestamp(eatenAt, 'Time');
  if (time > now + 10 * 60_000) throw bad('That time is in the future. Pick when you actually ate it.');
  if (time < now - 366 * DAY_MS) throw bad('That time is too far in the past.');
  const planned = meal.items[index];
  let factor = 1;
  if (calories !== undefined && calories !== null && calories !== '') {
    const eaten = number(calories, 'Calories eaten', { min: 1, max: 100_000 });
    if (planned.calories > 0) factor = eaten / planned.calories;
  }
  const food = { id: newId(), ...parseFood(factor === 1 ? planned : scaleFood(planned, factor)), eatenAt: time, createdAt: now };
  return { food, remaining: meal.items.filter((_, i) => i !== index) };
}

/** Rebuilds a stored food from untrusted data (an imported backup). Throws if it is not valid. */
export function normalizeFoodRecord(raw) {
  if (!isObject(raw)) throw bad('Invalid food.');
  const food = parseFood(raw);
  const eatenAt = timestamp(raw.eatenAt, 'Time');
  return { id: normalizeId(raw.id), ...food, eatenAt, createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : eatenAt };
}

export function normalizeMealRecord(raw) {
  if (!isObject(raw)) throw bad('Invalid meal.');
  const scheduledAt = timestamp(raw.scheduledAt, 'Time');
  return {
    id: normalizeId(raw.id),
    name: text(raw.name, 'Meal name', { max: 60 }),
    scheduledAt,
    items: parseItems(raw.items),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : scheduledAt,
  };
}

function normalizeId(id) {
  const s = typeof id === 'number' ? String(id) : id;
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(s)) throw bad('Invalid id.');
  return s;
}

export const foodDto = (r) => ({
  id: r.id, name: r.name, category: r.category, color: r.color, variant: r.variant, grams: r.grams,
  calories: r.calories, protein: r.protein, carbs: r.carbs, fat: r.fat, eatenAt: r.eatenAt,
  ...(r.portion ? { portion: r.portion } : {}),
  ...(r.micros ? { micros: r.micros } : {}),
});

export const mealDto = (r) => ({
  id: r.id, name: r.name, scheduledAt: r.scheduledAt, items: r.items, totals: sumMacros(r.items),
});

const byTime = (field) => (a, b) => a[field] - b[field] || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);
export const sortFoods = (foods) => [...foods].sort(byTime('eatenAt'));
export const sortMeals = (meals) => [...meals].sort(byTime('scheduledAt'));

/* ---------------------------------------------------------------- views */

/**
 * What the home screen shows. Today's foods are solid. Planned meals that are not eaten yet stay on the plate,
 * see-through, whatever else is logged: `upcoming` is every planned meal from the start of today on (one whose
 * time has passed is still waiting to be confirmed), and `planned` is the ones drawn: only the ones planned for
 * today. A meal planned for a later day is not on the plate until its own day (it can still be looked at from the
 * calendar). `end` is the end of today (it defaults to the next midnight).
 * mode 'planned' (something is planned for today), else 'eaten' (only foods), else 'empty'.
 */
export function buildPlate({ eaten, upcoming, now, end }) {
  const foods = sortFoods(eaten).map(foodDto);
  const next = sortMeals(upcoming).slice(0, 10).map(mealDto);
  const day = new Date(now);
  const dayEnd = Number.isFinite(end) ? end : new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const planned = next.filter((meal) => meal.scheduledAt < dayEnd);
  return {
    now,
    mode: planned.length ? 'planned' : foods.length ? 'eaten' : 'empty',
    eaten: foods,
    totals: sumMacros(foods),
    next: next[0] ?? null,
    upcoming: next,
    planned,
  };
}

/** Day buckets use the viewer's time zone, so a 11 pm snack lands on the day it was eaten. */
export function dayFormatter(value) {
  let timeZone = typeof value === 'string' ? value : 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
  } catch {
    timeZone = 'UTC';
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
}

/** Per-day totals for the calendar: { "2026-12-01": { calories, protein, carbs, fat, count, planned, plannedCalories } } */
export function buildCalendar({ foods, meals, tz }) {
  const fmt = dayFormatter(tz);
  const days = {};
  const bucket = (ts) => (days[fmt.format(ts)] ??= {
    calories: 0, protein: 0, carbs: 0, fat: 0, count: 0, planned: 0, plannedCalories: 0,
  });
  for (const f of foods) {
    const d = bucket(f.eatenAt);
    d.calories += f.calories;
    d.protein += f.protein;
    d.carbs += f.carbs;
    d.fat += f.fat;
    d.count += 1;
  }
  for (const m of meals) {
    const d = bucket(m.scheduledAt);
    d.planned += 1;
    d.plannedCalories += sumMacros(m.items).calories;
  }
  for (const d of Object.values(days)) {
    for (const key of ['calories', 'protein', 'carbs', 'fat', 'plannedCalories']) d[key] = Math.round(d[key] * 10) / 10;
  }
  return days;
}

export function checkWindow(start, end, maxDays) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start || end - start > maxDays * DAY_MS) {
    throw bad('Invalid date range.');
  }
}
