import { HttpError, isObject } from './validate.js';

export const THEMES = ['auto', 'light', 'dark'];
export const ACCENTS = ['green', 'blue', 'orange', 'purple', 'pink'];
export const PLATES = ['classic', 'slate', 'sky', 'blush', 'sage'];
export const BACKGROUNDS = ['soft', 'sunrise', 'ocean', 'meadow', 'plain'];
export const SWIPES = ['arrows', 'natural'];

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'auto',
  accent: 'green',
  plate: 'classic',
  background: 'soft',
  spin: true,          // plate turns slowly on the home screen
  hints: true,         // arrow buttons around the home screen
  calorieLimit: 2000,  // daily limit used by the calendar rings and the totals view
  weekStart: 0,        // 0 = Sunday, 1 = Monday
  swipe: 'arrows',     // 'arrows': swipe left = left arrow. 'natural': drag the page like a map
  servings: {},        // default grams per food id, e.g. { chicken: 200 }
});

export const defaultSettings = () => ({ ...DEFAULT_SETTINGS, servings: {} });

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw new HttpError(400, `Invalid ${label}.`);
  return value;
}

function integer(value, label, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${label} must be a whole number between ${min} and ${max}.`);
  return n;
}

/**
 * Validates a settings object. Unknown keys are dropped, missing keys fall back to
 * the defaults, and any value that is present but invalid is rejected.
 */
export function parseSettings(body) {
  if (!isObject(body)) throw new HttpError(400, 'Invalid settings.');
  const s = defaultSettings();

  if ('theme' in body) s.theme = oneOf(body.theme, THEMES, 'theme');
  if ('accent' in body) s.accent = oneOf(body.accent, ACCENTS, 'accent color');
  if ('plate' in body) s.plate = oneOf(body.plate, PLATES, 'plate style');
  if ('background' in body) s.background = oneOf(body.background, BACKGROUNDS, 'background');
  if ('swipe' in body) s.swipe = oneOf(body.swipe, SWIPES, 'swipe direction');
  for (const key of ['spin', 'hints']) {
    if (key in body) {
      if (typeof body[key] !== 'boolean') throw new HttpError(400, `Invalid ${key}.`);
      s[key] = body[key];
    }
  }
  if ('calorieLimit' in body) s.calorieLimit = integer(body.calorieLimit, 'Calorie limit', 500, 10000);
  if ('weekStart' in body) s.weekStart = oneOf(body.weekStart, [0, 1], 'week start');

  if ('servings' in body) {
    if (!isObject(body.servings)) throw new HttpError(400, 'Invalid serving sizes.');
    const entries = Object.entries(body.servings);
    if (entries.length > 80) throw new HttpError(400, 'Too many serving sizes.');
    for (const [id, grams] of entries) {
      if (!/^[a-z0-9_]{1,24}$/.test(id)) throw new HttpError(400, 'Invalid food id in serving sizes.');
      s.servings[id] = integer(grams, 'Serving size', 1, 5000);
    }
  }
  return s;
}

/** Reads stored JSON; anything unreadable falls back to the defaults. */
export function loadSettings(json) {
  try {
    return parseSettings(JSON.parse(json));
  } catch {
    return defaultSettings();
  }
}
