import { NUTRIENTS, nutrientInfo } from './nutrients.js';

// Turns the text read off a photo of a nutrition label into numbers. Plain module (no browser
// APIs): the photo is read by label-scan.js, and everything here works on its text.
//
// Reading text from a photo is never perfect, so nothing in here is trusted on its own: the
// result only pre-fills a form that the person checks against the label and corrects. Anything
// that looks wrong gets a warning (see `labelWarnings`) rather than being silently fixed.

/* ------------------------------------------------------------ cleaning up */

/** Tidies what a text reader gets wrong most often in a label: stray rules, 0 read as O, mcg as meg. */
export function cleanText(raw) {
  return String(raw ?? '')
    .replace(/\r/g, '')
    .replace(/[μµ]/g, 'µ')
    .replace(/[|_~=[\]{}<>\\]/g, ' ')
    .replace(/[•·●○◦]/g, ' ')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // 1,840 -> 1840
    .replace(/(\d),(\d)/g, '$1.$2')          // 0,5 g -> 0.5 g
    .replace(/\bO(?=\s*(?:g|mg|mcg|meg|µg)\b)/g, '0') // "Og" is a zero
    .replace(/(\d)\s*meg\b/gi, '$1mcg')
    .replace(/(\d)O(?=\d|\s*(?:g|mg|mcg|µg|%))/g, '$10')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/* ----------------------------------------------------------------- numbers */

const NUMBER = /(\d+(?:\.\d+)?|\.\d+)\s*(mcg|µg|ug|mg|grams?|g|iu|kcal|cal|ml|%)?(?![a-z0-9])/gi;
const UNIT = { gram: 'g', grams: 'g' };

/** Every number in `text` with its unit, if one follows: [{ value, unit }]. */
function numbersIn(text) {
  const out = [];
  for (const m of text.matchAll(NUMBER)) {
    const unit = (m[2] ?? '').toLowerCase();
    out.push({ value: Number(m[1]), unit: UNIT[unit] ?? unit });
  }
  return out;
}

const round3 = (n) => Math.round(n * 1000) / 1000;

/* ------------------------------------------------------------- label names */

const MICRO_NAME = {
  vitA: /vitamin\s*a\b/i,
  vitC: /vitamin\s*c\b|ascorbic/i,
  vitD: /vitamin\s*d\d?\b/i,
  vitE: /vitamin\s*e\b/i,
  vitK: /vitamin\s*k\b/i,
  b1: /thiamin/i,
  b2: /riboflavin/i,
  b3: /niacin/i,
  b6: /vitamin\s*b\s*-?\s*6\b/i,
  folate: /folate|folic\s*acid/i,
  b12: /vitamin\s*b\s*-?\s*12\b/i,
  calcium: /calcium/i,
  iron: /\biron\b/i,
  magnesium: /magnesium/i,
  potassium: /potassium/i,
  zinc: /\bzinc\b/i,
  sodium: /\bsodium\b/i,
};

// Any name a label line can start the next value with, so a value is never taken from the next nutrient's text.
const ANY_NAME = new RegExp([
  ...Object.values(MICRO_NAME).map((re) => re.source),
  'total\\s*fat', 'saturated', 'trans\\s*fat', 'cholesterol', 'carbohydrate', 'dietary\\s*fib', 'sugars', 'protein', 'calories',
].join('|'), 'i');

/** The text after the first match of `re` in `line`, cut off where the next nutrient name starts. */
function after(line, re) {
  const m = re.exec(line);
  if (!m) return null;
  let rest = line.slice(m.index + m[0].length);
  const next = ANY_NAME.exec(rest);
  if (next) rest = rest.slice(0, next.index);
  return rest;
}

/** The amount in grams/mg/etc. in `rest`: the first number that has one of `units`, else the first bare number. */
function amountIn(rest, units) {
  const found = numbersIn(rest);
  const withUnit = found.find((n) => units.includes(n.unit));
  if (withUnit) return { value: withUnit.value, unit: withUnit.unit, guess: false };
  const bare = found.find((n) => n.unit === '');
  return bare ? { value: bare.value, unit: null, guess: true } : null;
}

/* ---------------------------------------------------------------- the parts */

const fraction = (text) => {
  const [a, b] = text.split('/');
  return b ? Number(a) / Number(b) : Number(a);
};

/**
 * What the grams of a serving must roughly be, from the household measure written beside them ("2 Tbsp", "2/3 cup",
 * "1 oz"): a tablespoon of any food weighs between about 2 g and 30 g. Returns [least, most], or null when the
 * text names no measure that says anything about weight.
 */
function gramsRange(text) {
  const m = /(?:(\d+)\s+)?(\d+\/\d+|\d+(?:\.\d+)?)\s*(tbsp|tbs|tablespoons?|tsp|teaspoons?|cups?|fl\.?\s*oz|oz|ounces?)\b/i.exec(text);
  if (!m) return null;
  const quantity = (m[1] ? Number(m[1]) : 0) + fraction(m[2]);
  if (!(quantity > 0)) return null;
  const unit = m[3].toLowerCase().replace(/[\s.]/g, '');
  if (unit === 'oz' || unit.startsWith('ounce')) return [quantity * 28.35 * 0.8, quantity * 28.35 * 1.25];
  const [ml, least, most] = {
    tbsp: [15, 0.15, 2.2], tbs: [15, 0.15, 2.2], tablespoon: [15, 0.15, 2.2], tablespoons: [15, 0.15, 2.2],
    tsp: [5, 0.15, 2.2], teaspoon: [5, 0.15, 2.2], teaspoons: [5, 0.15, 2.2],
    cup: [240, 0.03, 1.6], cups: [240, 0.03, 1.6], floz: [30, 0.2, 1.6],
  }[unit];
  return [quantity * ml * least, quantity * ml * most];
}

/**
 * A serving whose grams do not fit its own household measure ("2 Tbsp (289g)": the reader saw an extra digit) is
 * offered as a guess for the person to check; if dropping the last digit makes it fit, that is the guess.
 */
function checked(serving) {
  const range = serving.grams > 0 && !serving.ml ? gramsRange(serving.text) : null;
  if (!range || (serving.grams >= range[0] * 0.8 && serving.grams <= range[1] * 1.15)) return serving;
  const shorter = Math.floor(serving.grams / 10);
  const fits = serving.grams >= 100 && shorter >= range[0] * 0.8 && shorter <= range[1] * 1.15;
  return { ...serving, grams: fits ? shorter : serving.grams, guess: true };
}

/** "2 Tbsp (28g)" -> { grams: 28, text: '2 Tbsp (28g)', ml: false }. */
function readServing(lines) {
  const at = lines.findIndex((line) => /serving\s*size/i.test(line));
  if (at >= 0) {
    // The size is on the same line, or (when the label is laid out in rows) on the next one.
    for (const text of [lines[at], `${lines[at]} ${lines[at + 1] ?? ''}`]) {
      const rest = text.replace(/.*?serving\s*size:?/i, '').trim();
      const inBrackets = /\(\s*(\d+(?:\.\d+)?)\s*(g|grams?|ml)\s*\)/i.exec(rest);
      if (inBrackets) return checked({ grams: Number(inBrackets[1]), text: rest, ml: /ml/i.test(inBrackets[2]), guess: false });
      const plain = /(\d+(?:\.\d+)?)\s*(g|grams?|ml)\b/i.exec(rest);
      if (plain) return checked({ grams: Number(plain[1]), text: rest, ml: /ml/i.test(plain[2]), guess: false });
      // "(289)" is a (28g) whose g was read as a 9: offered as a guess, for the person to check.
      const misread = /\(\s*(\d{1,3})[9q]\s*\)/.exec(rest);
      if (misread) return { grams: Number(misread[1]), text: rest, ml: false, guess: true };
    }
    return { grams: null, text: lines[at].replace(/.*?serving\s*size:?/i, '').trim() || null, ml: false, guess: false };
  }
  if (/per\s*100\s*(g|ml)\b/i.test(lines.join(' '))) return { grams: 100, text: 'per 100 g', ml: /per\s*100\s*ml/i.test(lines.join(' ')), guess: false };
  return { grams: null, text: null, ml: false, guess: false };
}

function readCalories(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // European labels: "Energy 1230 kJ / 294 kcal".
    const kcal = /(\d+(?:\.\d+)?)\s*kcal/i.exec(line);
    if (kcal && /energy|calories/i.test(line)) return { value: Number(kcal[1]), guess: false };
    const m = /\bcalories\b(?!\s*(?:from|per\s+container))/i.exec(line);
    if (!m) continue;
    const rest = line.slice(m.index + m[0].length).replace(/^\W+/, '');
    const here = numbersIn(rest).find((n) => ['', 'kcal', 'cal'].includes(n.unit));
    if (here) return { value: here.value, guess: false };
    // The big number is often on its own line under the word "Calories".
    const next = numbersIn(lines[i + 1] ?? '').find((n) => ['', 'kcal', 'cal'].includes(n.unit));
    if (next && /^\W*\d/.test(lines[i + 1])) return { value: next.value, guess: true };
  }
  return null;
}

/** Fat, carbohydrate or protein: the first line that names it with a number of grams after it. */
function readMacro(lines, { names, skip }) {
  for (const re of names) {
    for (const line of lines) {
      if (skip?.test(line)) continue;
      const rest = after(line, re);
      if (rest === null) continue;
      const amount = amountIn(rest, ['g']);
      if (amount) return { value: amount.value, guess: amount.guess };
    }
  }
  return null;
}

const FAT_SKIP = /saturated|saturates|trans\s*fat|poly|mono|unsaturated/i;
const MASS = { g: 1000, mg: 1, mcg: 0.001, µg: 0.001, ug: 0.001 }; // to mg

/** One vitamin or mineral, in the unit the app keeps it in. Falls back to the % Daily Value when no amount is shown. */
function readMicro(lines, nutrient) {
  const re = MICRO_NAME[nutrient.key];
  for (const line of lines) {
    const rest = after(line, re);
    if (rest === null) continue;
    const found = numbersIn(rest);
    const mass = found.find((n) => n.unit in MASS || n.unit === 'iu');
    if (mass) {
      if (mass.unit === 'iu') {
        if (nutrient.key === 'vitD') return { value: round3(mass.value / 40), guess: false }; // 40 IU = 1 µg
      } else {
        const mg = mass.value * MASS[mass.unit];
        const value = nutrient.unit === 'mg' ? mg : mg * 1000; // the app keeps some in µg
        return { value: round3(value), guess: false };
      }
    }
    const percent = found.find((n) => n.unit === '%');
    if (percent && percent.value <= 1000) return { value: round3((percent.value / 100) * nutrient.dv), guess: true, fromDv: true };
  }
  return null;
}

/* -------------------------------------------------------------------- main */

/**
 * Reads the text of a label. Everything is "per serving", as the label shows it:
 *   { servingGrams, servingText, servingIsMl, calories, protein, carbs, fat, micros: { vitD: 2, calcium: 260 },
 *     guessed: ['fat', ...] }
 * A field the text did not give is null (or left out of `micros`). `guessed` lists fields read without a clear unit
 * or worked out from a % Daily Value, which deserve a second look.
 */
export function parseLabelText(raw) {
  const lines = cleanText(raw).split('\n');
  const guessed = [];
  const take = (key, found) => {
    if (!found) return null;
    if (found.guess) guessed.push(key);
    return found.value;
  };

  const serving = readServing(lines);
  if (serving.guess) guessed.push('servingGrams');
  const out = {
    servingGrams: serving.grams,
    servingText: serving.text,
    servingIsMl: serving.ml,
    calories: take('calories', readCalories(lines)),
    fat: take('fat', readMacro(lines, { names: [/total\s*fat/i, /^\W*fat\b/i], skip: FAT_SKIP })),
    carbs: take('carbs', readMacro(lines, { names: [/total\s*carbohydrates?/i, /total\s*carbs?\b/i, /^\W*carbohydrates?\b/i, /^\W*carbs\b/i] })),
    protein: take('protein', readMacro(lines, { names: [/\bprotein\b/i] })),
    micros: {},
    guessed,
  };
  for (const nutrient of NUTRIENTS) {
    const value = take(nutrient.key, readMicro(lines, nutrient));
    if (value !== null) out.micros[nutrient.key] = value;
  }
  return out;
}

/* ----------------------------------------------------- several readings */

const FIELDS = ['servingGrams', 'calories', 'fat', 'carbs', 'protein'];

/**
 * A photo is read more than once (at different sizes, which a text reader is sensitive to), and the readings are
 * combined: for every number the value most readings agree on wins, and a number that was read with a clear unit
 * counts for more than one that was only a guess. Returns the same shape as `parseLabelText`.
 */
export function mergeReadings(readings) {
  if (readings.length === 1) return readings[0];
  const vote = (get) => {
    const votes = new Map();
    readings.forEach((reading, order) => {
      const found = get(reading);
      if (!found) return;
      const entry = votes.get(found.value) ?? { value: found.value, weight: 0, sure: false, order, reading };
      entry.weight += found.guess ? 1 : 2;
      if (!found.guess && !entry.sure) entry.reading = reading; // the text shown beside the number is from a clear reading of it
      if (!found.guess) entry.sure = true;
      votes.set(found.value, entry);
    });
    return [...votes.values()].sort((a, b) => b.weight - a.weight || a.order - b.order)[0] ?? null;
  };
  const guessed = [];
  const out = { micros: {}, guessed };
  for (const key of FIELDS) {
    const best = vote((r) => (r[key] === null || r[key] === undefined ? null : { value: r[key], guess: r.guessed.includes(key) }));
    out[key] = best ? best.value : null;
    if (best && !best.sure) guessed.push(key);
    if (key === 'servingGrams') {
      out.servingText = best?.reading.servingText ?? readings.find((r) => r.servingText)?.servingText ?? null;
      out.servingIsMl = best?.reading.servingIsMl ?? false;
    }
  }
  for (const nutrient of NUTRIENTS) {
    const best = vote((r) => (Number.isFinite(r.micros[nutrient.key]) ? { value: r.micros[nutrient.key], guess: r.guessed.includes(nutrient.key) } : null));
    if (!best) continue;
    out.micros[nutrient.key] = best.value;
    if (!best.sure) guessed.push(nutrient.key);
  }
  return out;
}

/** True when everything a label must give (serving size, calories, fat, carbs, protein) was read, with nothing doubtful. */
export function isComplete(v) {
  return FIELDS.every((key) => Number.isFinite(v[key])) && v.guessed.length === 0 && labelWarnings(v).length === 0;
}
/* ---------------------------------------------------------------- checking */

/**
 * Things that look wrong in what was read (or typed), so the person looks twice before saving:
 * a missing serving size, macros heavier than the serving, calories that do not fit the macros.
 * Returns a list of plain sentences; empty when everything is plausible.
 */
export function labelWarnings(v) {
  const out = [];
  const known = (n) => typeof n === 'number' && Number.isFinite(n);
  if (!(known(v.servingGrams) && v.servingGrams > 0)) out.push('Enter the serving size in grams (the number in brackets on the label, like 28 for "2 Tbsp (28g)").');
  const macros = [v.protein, v.carbs, v.fat];
  if (known(v.servingGrams) && v.servingGrams > 0) {
    for (const [label, grams] of [['Protein', v.protein], ['Carbs', v.carbs], ['Fat', v.fat]]) {
      if (known(grams) && grams > v.servingGrams * 1.05) out.push(`${label} (${grams} g) is more than the whole serving (${v.servingGrams} g). Check it.`);
    }
  }
  if (known(v.servingGrams) && macros.every(known) && macros.reduce((a, b) => a + b, 0) > v.servingGrams * 1.05 && !out.some((w) => /more than the whole serving/.test(w))) {
    out.push('Protein, carbs and fat add up to more than the serving size. Check those numbers, and the serving size.');
  }
  if (known(v.calories) && macros.every(known)) {
    const expected = 4 * v.protein + 4 * v.carbs + 9 * v.fat;
    const gap = Math.abs(v.calories - expected);
    if (gap > 30 && gap > 0.3 * Math.max(v.calories, expected)) {
      out.push(`The calories (${Math.round(v.calories)}) do not match the protein, carbs and fat (about ${Math.round(expected)}). One of them may have been read wrong.`);
    }
  }
  for (const [key, amount] of Object.entries(v.micros ?? {})) {
    const info = nutrientInfo(key);
    if (info && known(amount) && amount > info.dv * 10) out.push(`${info.label} looks very high. Check its number and unit.`);
  }
  return out;
}
