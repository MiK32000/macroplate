import { cleanMicros } from '../nutrients.js';
import { per100FromServing } from './labels.js';
import { newId, parseFood } from './records.js';
import { DataError, isObject } from './settings.js';

// The foods a person added with "Custom food" and keeps: saved on this device, next to their meals (and in
// backups and in what moves to another device), so a food typed once can be picked again with one tap, updated
// from a photo of its label, or removed in Settings.
//
// A saved food holds what is needed to draw it and to count it for any amount, like the app's own foods:
//   { id, name, category, variant, color,      // its look (the 3D model the plate draws it with)
//     serving,                                  // grams filled in when it is picked
//     per100: { calories, protein, carbs, fat, micros? },
//     createdAt, updatedAt, labelAt? }          // labelAt: when its numbers were last read from a label photo
// Plain module (no browser APIs).

export const MAX_CUSTOM_FOODS = 200;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const bad = (message) => new DataError(message);
const round3 = (n) => Math.round(n * 1000) / 1000;

export const newCustomFoodId = (cryptoImpl) => `my-${newId(cryptoImpl).replaceAll('-', '').slice(0, 12)}`;

/** Two names are the same food when they differ only in capitals or in spaces around them. */
export const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** The saved foods, A to Z. */
export const listCustomFoods = (set) => Object.values(set ?? {})
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1));

function amount(value, label, max) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw bad(`${label} must be a number.`);
  if (n < 0 || n > max) throw bad(`${label} comes to more than 100 g of food can hold. Check the amount and the numbers.`);
  return round3(n);
}

/** Per-100 g numbers, checked: what 100 g of any food could hold. Kept to a thousandth, so the amount typed comes back exactly. */
function checkedPer100(raw) {
  if (!isObject(raw)) throw bad('Invalid numbers.');
  const per100 = {
    calories: amount(raw.calories, 'Calories', 1000),
    protein: amount(raw.protein, 'Protein', 100),
    carbs: amount(raw.carbs, 'Carbs', 100),
    fat: amount(raw.fat, 'Fat', 100),
  };
  // 100 g of food cannot hold more than 100 g of protein, carbs and fat together (a little slack for rounding).
  if (per100.protein + per100.carbs + per100.fat > 105) {
    throw bad('Protein, carbs and fat come to more than the amount itself. Check the numbers and the amount.');
  }
  const micros = cleanMicros(raw.micros, (message) => { throw bad(message); });
  return { ...per100, ...(micros ? { micros } : {}) };
}

/**
 * Checks one saved food (from the screens or from a backup) and returns it in its fixed shape. `id` is the food's
 * own id; `body` is `{ name, category, color?, variant?, serving, per100 }` with optional `createdAt`, `updatedAt`, `labelAt`.
 */
export function parseCustomFood(id, body, now = Date.now()) {
  if (typeof id !== 'string' || !ID.test(id)) throw bad('Invalid food.');
  if (!isObject(body)) throw bad('Invalid food.');
  // The look and the name follow the same rules as any food that is logged (parseFood), so a saved food can always be logged.
  const look = parseFood({
    name: body.name, category: body.category, color: body.color, variant: body.variant, grams: body.serving, calories: 0, protein: 0, carbs: 0, fat: 0,
  });
  const time = (value, fallback) => (Number.isInteger(value) && value >= 0 && value <= 8.64e15 ? value : fallback);
  const updatedAt = time(body.updatedAt, Number.isFinite(now) ? now : Date.now());
  const labelAt = time(body.labelAt, null);
  return {
    id,
    name: look.name,
    category: look.category,
    color: look.color,
    variant: look.variant,
    serving: look.grams,
    per100: checkedPer100(body.per100),
    createdAt: time(body.createdAt, updatedAt),
    updatedAt,
    ...(labelAt === null ? {} : { labelAt }),
  };
}

/** Cleans a whole set from outside (a backup file or what is on the device). Entries that fail the checks are dropped. */
export function cleanCustomFoods(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [id, entry] of Object.entries(raw).slice(0, MAX_CUSTOM_FOODS)) {
    try {
      out[id] = parseCustomFood(id, entry);
    } catch { /* an unreadable entry is simply not imported */ }
  }
  return out;
}

/**
 * Keeps a food that was just typed into the "Custom food" form (`entered`: its name, look, the grams eaten and the
 * totals for those grams, and vitamins and minerals for them if typed). A food with the same name is updated: the
 * numbers typed now replace its old ones (vitamins and minerals not typed again are kept), and the amount typed
 * becomes the amount filled in next time. Returns `{ set, food, created }`; `set` is the new set of saved foods.
 */
export function rememberEntered(set, entered, { now = Date.now(), makeId = newCustomFoodId } = {}) {
  if (!isObject(entered)) throw bad('Invalid food.');
  const grams = Number(entered.grams);
  const existing = Object.values(set).find((f) => sameName(f.name, entered.name));
  if (!existing && Object.keys(set).length >= MAX_CUSTOM_FOODS) {
    throw bad(`Your foods holds up to ${MAX_CUSTOM_FOODS}. Delete one in Settings first.`);
  }
  const typed = per100FromServing({
    calories: entered.calories, protein: entered.protein, carbs: entered.carbs, fat: entered.fat, micros: entered.micros,
  }, grams);
  const micros = { ...(existing?.per100.micros ?? {}), ...(typed.micros ?? {}) };
  const food = parseCustomFood(existing?.id ?? makeId(), {
    name: entered.name, category: entered.category, color: entered.color, variant: entered.variant, serving: grams,
    per100: { ...typed, ...(Object.keys(micros).length ? { micros } : {}) },
    createdAt: existing?.createdAt, updatedAt: now,
  }, now);
  return { set: { ...set, [food.id]: food }, food, created: !existing };
}

/**
 * Changes one saved food (Settings: edit, or numbers read from a label). `body` is `{ name, category, color, variant,
 * serving, per100 }`. Vitamins and minerals the new numbers do not list are kept. `fromLabel` marks the numbers as read
 * from a label photo. Another food cannot have the same name.
 */
export function updateCustomFood(set, id, body, { now = Date.now(), fromLabel = false } = {}) {
  const old = isObject(set) && Object.hasOwn(set, id) ? set[id] : null;
  if (!old) throw new DataError('Not found.', 404);
  const food = parseCustomFood(id, {
    ...old, ...body,
    per100: {
      ...(isObject(body.per100) ? body.per100 : old.per100),
      micros: { ...(old.per100.micros ?? {}), ...(isObject(body.per100?.micros) ? body.per100.micros : {}) },
    },
    createdAt: old.createdAt, updatedAt: now, labelAt: fromLabel ? now : old.labelAt,
  }, now);
  const clash = Object.values(set).find((f) => f.id !== id && sameName(f.name, food.name));
  if (clash) throw bad(`You already have a food called ${clash.name}.`);
  return { set: { ...set, [id]: food }, food };
}

/** Removes one saved food from a set. Returns the new set. */
export function withoutCustomFood(set, id) {
  const next = { ...set };
  delete next[id];
  return next;
}

/** A saved food's numbers per `grams` (for showing it in the form that edits it). */
export function perServing(food, grams) {
  const k = grams / 100;
  const micros = food.per100.micros ? Object.fromEntries(Object.entries(food.per100.micros).map(([key, value]) => [key, Number((value * k).toPrecision(4))])) : {};
  const tenth = (n) => Math.round(n * k * 10) / 10;
  return {
    servingGrams: grams, calories: tenth(food.per100.calories), protein: tenth(food.per100.protein), carbs: tenth(food.per100.carbs), fat: tenth(food.per100.fat), micros,
  };
}
