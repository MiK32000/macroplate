// Vitamins and minerals, next to the macros. Plain module (no browser APIs): the server's food
// lookup, the on-device records and the screens all use the same list.
//
// A food's `micros` holds only the nutrients that are actually known: { vitC: 12.5, calcium: 80 }.
// A nutrient that is missing is unknown, which is not the same as zero, so totals always say how
// many foods they are based on.
//
// `dv` is the FDA Daily Value for adults (the 100% on a Nutrition Facts label). Sodium's is a
// limit to stay under rather than a target to reach. `fdc` is the USDA FoodData Central nutrient id.

export const NUTRIENTS = [
  { key: 'vitA',      label: 'Vitamin A',       unit: 'µg', group: 'vitamin', dv: 900,  fdc: 1106 },
  { key: 'vitC',      label: 'Vitamin C',       unit: 'mg', group: 'vitamin', dv: 90,   fdc: 1162 },
  { key: 'vitD',      label: 'Vitamin D',       unit: 'µg', group: 'vitamin', dv: 20,   fdc: 1114, fdcIU: 1110 }, // 40 IU = 1 µg
  { key: 'vitE',      label: 'Vitamin E',       unit: 'mg', group: 'vitamin', dv: 15,   fdc: 1109 },
  { key: 'vitK',      label: 'Vitamin K',       unit: 'µg', group: 'vitamin', dv: 120,  fdc: 1185 },
  { key: 'b1',        label: 'Thiamin (B1)',    unit: 'mg', group: 'vitamin', dv: 1.2,  fdc: 1165 },
  { key: 'b2',        label: 'Riboflavin (B2)', unit: 'mg', group: 'vitamin', dv: 1.3,  fdc: 1166 },
  { key: 'b3',        label: 'Niacin (B3)',     unit: 'mg', group: 'vitamin', dv: 16,   fdc: 1167 },
  { key: 'b6',        label: 'Vitamin B6',      unit: 'mg', group: 'vitamin', dv: 1.7,  fdc: 1175 },
  { key: 'folate',    label: 'Folate (B9)',     unit: 'µg', group: 'vitamin', dv: 400,  fdc: 1190 },
  { key: 'b12',       label: 'Vitamin B12',     unit: 'µg', group: 'vitamin', dv: 2.4,  fdc: 1178 },
  { key: 'calcium',   label: 'Calcium',         unit: 'mg', group: 'mineral', dv: 1300, fdc: 1087 },
  { key: 'iron',      label: 'Iron',            unit: 'mg', group: 'mineral', dv: 18,   fdc: 1089 },
  { key: 'magnesium', label: 'Magnesium',       unit: 'mg', group: 'mineral', dv: 420,  fdc: 1090 },
  { key: 'potassium', label: 'Potassium',       unit: 'mg', group: 'mineral', dv: 4700, fdc: 1092 },
  { key: 'zinc',      label: 'Zinc',            unit: 'mg', group: 'mineral', dv: 11,   fdc: 1095 },
  { key: 'sodium',    label: 'Sodium',          unit: 'mg', group: 'mineral', dv: 2300, fdc: 1093, limit: true },
];

export const NUTRIENT_KEYS = NUTRIENTS.map((n) => n.key);
const BY_KEY = Object.fromEntries(NUTRIENTS.map((n) => [n.key, n]));
export const nutrientInfo = (key) => BY_KEY[key];

const MAX_AMOUNT = 5_000_000; // far above any real food, so only nonsense is refused
const round3 = (n) => Math.round(n * 1000) / 1000;
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Checks `micros` from untrusted data (a form, a backup). Unknown keys are dropped; a known key
 * with a value that is not a number from 0 up is an error. Returns null when nothing is left.
 */
export function cleanMicros(raw, fail = (message) => { throw new Error(message); }) {
  if (raw === undefined || raw === null) return null;
  if (!isPlain(raw)) return fail('Vitamins and minerals are not valid.');
  const out = {};
  for (const key of NUTRIENT_KEYS) {
    if (!(key in raw) || raw[key] === null || raw[key] === '') continue;
    const n = typeof raw[key] === 'string' ? Number(raw[key]) : raw[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) {
      return fail(`${BY_KEY[key].label} must be a number from 0 up.`);
    }
    out[key] = round3(n);
  }
  return Object.keys(out).length ? out : null;
}

/** Amounts for `grams` of a food whose per-100 g `micros` are known (null if none are). */
export function scaleMicros(micros, grams) {
  if (!micros) return null;
  const k = (Number(grams) || 0) / 100;
  const out = {};
  for (const key of NUTRIENT_KEYS) if (Number.isFinite(micros[key])) out[key] = round3(micros[key] * k);
  return Object.keys(out).length ? out : null;
}

/** The reverse: per-100 g values from the amounts for `grams`. */
export function perHundred(micros, grams) {
  return scaleMicros(micros, grams > 0 ? 10000 / grams : 0);
}

/**
 * Adds up the vitamins and minerals of a list of foods:
 *   { count, totals: { vitC: 41.2 }, known: { vitC: 2 } }
 * `known[key]` is how many of the `count` foods listed that nutrient, so a total can say
 * "based on 2 of 3 foods" instead of pretending the others have none.
 */
export function sumMicros(foods) {
  const totals = {};
  const known = {};
  for (const food of foods) {
    for (const key of NUTRIENT_KEYS) {
      const v = food.micros?.[key];
      if (!Number.isFinite(v)) continue;
      totals[key] = (totals[key] ?? 0) + v;
      known[key] = (known[key] ?? 0) + 1;
    }
  }
  for (const key of Object.keys(totals)) totals[key] = round3(totals[key]);
  return { count: foods.length, totals, known };
}

/** Percent of the Daily Value, e.g. 43 (not capped, so 250 means two and a half days' worth). */
export function percentDV(key, amount) {
  const info = BY_KEY[key];
  return info ? Math.round((amount / info.dv) * 100) : 0;
}

/** "41.2 mg": the number gets fewer decimals the larger it is. */
export function formatAmount(key, amount) {
  const unit = BY_KEY[key]?.unit ?? '';
  const digits = amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
  return `${Number(amount.toFixed(digits))} ${unit}`;
}

/** Reads the vitamins and minerals out of a USDA nutrient list ({ [nutrientId]: value }, per 100 g). */
export function microsFromFdc(byId) {
  const out = {};
  for (const n of NUTRIENTS) {
    let v = byId[n.fdc];
    if (!Number.isFinite(v) && n.fdcIU && Number.isFinite(byId[n.fdcIU])) v = byId[n.fdcIU] / 40;
    if (Number.isFinite(v) && v >= 0) out[n.key] = round3(v);
  }
  return Object.keys(out).length ? out : null;
}

/** Built-in foods keep their numbers as a list in NUTRIENTS order (null = not known). */
export function microsFromList(list) {
  const out = {};
  NUTRIENTS.forEach((n, i) => { if (Number.isFinite(list?.[i])) out[n.key] = list[i]; });
  return Object.keys(out).length ? out : null;
}
