import { cleanMicros } from '../nutrients.js';
import { number, text } from './records.js';
import { DataError, isObject } from './settings.js';

// Numbers a person copied from a food's nutrition label. They replace the app's own numbers for that
// food, on this device only (kept next to the meals, in backups and in what moves to another device).
//
// A label is stored per 100 g, like the app's own food data:
//   { id: 'hummus' | 'fdc:170722', name: 'Hummus', per100: { calories, protein, carbs, fat, micros? }, updatedAt }
// `micros` holds only the vitamins and minerals the label listed; the others keep what the app already knows.
// Plain module (no browser APIs).

export const MAX_LABELS = 500;
const ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,39}$/;
const bad = (message) => new DataError(message);

/** Per-100 g values from what a label says for one serving of `servingGrams` (a label's numbers are per serving). */
export function per100FromServing(values, servingGrams) {
  const grams = Number(servingGrams);
  if (!Number.isFinite(grams) || grams < 1 || grams > 5000) throw bad('The serving size must be between 1 g and 5000 g.');
  const k = 100 / grams;
  const out = {
    calories: Number(values.calories) * k,
    protein: Number(values.protein) * k,
    carbs: Number(values.carbs) * k,
    fat: Number(values.fat) * k,
  };
  const micros = {};
  for (const [key, amount] of Object.entries(values.micros ?? {})) {
    if (amount === null || amount === undefined || amount === '') continue;
    micros[key] = Number(amount) * k;
  }
  if (Object.keys(micros).length) out.micros = micros;
  return out;
}

const tenth = (n) => Math.round(n * 10) / 10;

/** A food's per-100 g numbers in one line, for "was / now" comparisons: "250 kcal · P 7.1 g · C 14.3 g · F 21.4 g". */
export const per100Text = (n) => `${Math.round(n.calories)} kcal · P ${tenth(n.protein)} g · C ${tenth(n.carbs)} g · F ${tenth(n.fat)} g`;

/** Checks one food's label values. Returns `{ id, entry }` ready to store, or throws a DataError with a message to show. */
export function parseLabel(id, body, now = Date.now()) {
  if (typeof id !== 'string' || !ID.test(id)) throw bad('Invalid food.');
  if (!isObject(body) || !isObject(body.per100)) throw bad('Invalid label values.');
  const p = body.per100;
  const per100 = {
    calories: number(p.calories, 'Calories', { min: 0, max: 1000 }),
    protein: number(p.protein, 'Protein', { min: 0, max: 100 }),
    carbs: number(p.carbs, 'Carbs', { min: 0, max: 100 }),
    fat: number(p.fat, 'Fat', { min: 0, max: 100 }),
  };
  // 100 g of food cannot hold more than 100 g of protein, carbs and fat together (a little slack for rounding).
  if (per100.protein + per100.carbs + per100.fat > 105) {
    throw bad('Protein, carbs and fat come to more than the serving itself. Check the numbers and the serving size.');
  }
  const micros = cleanMicros(p.micros, (message) => { throw bad(message); });
  return {
    id,
    entry: { name: text(body.name, 'Name'), per100: { ...per100, ...(micros ? { micros } : {}) }, updatedAt: Number.isFinite(now) ? now : Date.now() },
  };
}

/**
 * Cleans a whole set of label values from outside (a backup file). Entries that fail the checks are dropped.
 * Returns `{ id: entry }` (possibly empty).
 */
export function cleanLabels(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [id, entry] of Object.entries(raw).slice(0, MAX_LABELS)) {
    try {
      const updatedAt = isObject(entry) && Number.isInteger(entry.updatedAt) ? entry.updatedAt : Date.now();
      const parsed = parseLabel(id, entry, updatedAt);
      out[parsed.id] = parsed.entry;
    } catch { /* an unreadable entry is simply not imported */ }
  }
  return out;
}

/** Adds (or replaces) one food's label values in a set, within the limit. Returns the new set. */
export function withLabel(labels, id, entry) {
  const next = { ...labels, [id]: entry };
  if (Object.keys(next).length > MAX_LABELS) throw bad(`You can update up to ${MAX_LABELS} foods from labels. Restore some first.`);
  return next;
}

/** Removes one food's label values from a set. Returns the new set. */
export function withoutLabel(labels, id) {
  const next = { ...labels };
  delete next[id];
  return next;
}
