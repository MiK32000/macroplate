export const CATEGORIES = [
  'meat', 'fish', 'egg', 'rice', 'pasta', 'bread', 'veggie',
  'salad', 'root', 'fruit', 'dairy', 'legume', 'sweet', 'other',
];

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

const bad = (message) => new HttpError(400, message);

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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
