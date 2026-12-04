// Settings are stored on the device, next to the meals. Plain module (no browser APIs).

export class DataError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const THEMES = ['auto', 'light', 'dark'];
export const ACCENTS = ['green', 'blue', 'orange', 'purple', 'pink'];
export const PLATES = ['classic', 'slate', 'sky', 'blush', 'sage'];
export const BACKGROUNDS = ['soft', 'sunrise', 'ocean', 'meadow', 'plain'];
export const SWIPE_MODES = ['drag', 'keys'];

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'auto',
  accent: 'green',
  plate: 'classic',
  background: 'soft',
  spin: true,          // plate turns slowly on the home screen
  hints: true,         // arrow buttons around the home screen
  calorieLimit: 2000,  // daily limit used by the calendar rings and the totals view
  weekStart: 0,        // 0 = Sunday, 1 = Monday
  swipeMode: 'drag',   // 'drag': drag the page like a map (swipe left = Calendar, swipe up = Plate totals). 'keys': swipe left = left arrow
  servings: {},        // default grams per food id, e.g. { chicken: 200 }
});

export const defaultSettings = () => ({ ...DEFAULT_SETTINGS, servings: {} });

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw new DataError(`Invalid ${label}.`);
  return value;
}

function integer(value, label, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new DataError(`${label} must be a whole number between ${min} and ${max}.`);
  return n;
}

/**
 * Validates a settings object. Unknown keys are dropped, missing keys fall back to the defaults,
 * and any value that is present but invalid is rejected.
 */
export function parseSettings(body) {
  if (!isObject(body)) throw new DataError('Invalid settings.');
  const s = defaultSettings();

  if ('theme' in body) s.theme = oneOf(body.theme, THEMES, 'theme');
  if ('accent' in body) s.accent = oneOf(body.accent, ACCENTS, 'accent color');
  if ('plate' in body) s.plate = oneOf(body.plate, PLATES, 'plate style');
  if ('background' in body) s.background = oneOf(body.background, BACKGROUNDS, 'background');
  if ('swipeMode' in body) s.swipeMode = oneOf(body.swipeMode, SWIPE_MODES, 'swipe direction');
  for (const key of ['spin', 'hints']) {
    if (key in body) {
      if (typeof body[key] !== 'boolean') throw new DataError(`Invalid ${key}.`);
      s[key] = body[key];
    }
  }
  if ('calorieLimit' in body) s.calorieLimit = integer(body.calorieLimit, 'Calorie limit', 500, 10000);
  if ('weekStart' in body) s.weekStart = oneOf(body.weekStart, [0, 1], 'week start');

  if ('servings' in body) {
    if (!isObject(body.servings)) throw new DataError('Invalid serving sizes.');
    const entries = Object.entries(body.servings);
    if (entries.length > 120) throw new DataError('Too many serving sizes.');
    for (const [id, grams] of entries) {
      if (!/^[a-z0-9_]{1,24}$/.test(id)) throw new DataError('Invalid food id in serving sizes.');
      s.servings[id] = integer(grams, 'Serving size', 1, 5000);
    }
  }
  return s;
}

/** Settings read back from storage; anything unreadable falls back to the defaults. */
export function loadSettings(raw) {
  try {
    return parseSettings(raw ?? {});
  } catch {
    return defaultSettings();
  }
}
