// What the home page's live demo "eats". The sentences go through the same parser the app's voice
// entry uses (voice-parse.js), and the foods come from the same built-in catalogue, so what the
// visitor sees on the plate is exactly what the app would draw. Plain module: no browser APIs.

import { macrosFor } from '../foods.js';
import { energySplit } from '../format.js';
import { parseVoice } from '../voice-parse.js';

export const DAILY_LIMIT = 2000; // kcal, the app's default daily limit

/** The sentences the demo types by itself, one meal each. */
export const HERO_PHRASES = [
  'two eggs, toast, a banana and orange juice for breakfast',
  'grilled chicken, rice, broccoli and an apple for lunch',
  'salmon, sweet potato, broccoli and a glass of milk for dinner',
];

/** Short sentences offered as "try this" buttons (all of them are understood by the built-in foods). */
export const TRY_PHRASES = ['two eggs and toast', 'pizza and a cola', 'pasta and a salad'];

/**
 * Turns a sentence into plate items.
 * Returns { items, meal, unknown }: `unknown` lists foods that were heard but are not in the built-in
 * catalogue (restaurant dishes, for example, which the app looks up online).
 */
export function itemsFromPhrase(text, now = new Date()) {
  const parsed = parseVoice(text, { now });
  const items = [];
  const unknown = [];
  for (const heard of parsed.items) {
    if (!heard.preset || !heard.grams) {
      unknown.push(heard.brand ? `${heard.phrase} (${heard.brand})`.trim() : heard.phrase);
      continue;
    }
    const preset = heard.preset;
    items.push({
      id: `demo-${preset.id}`,
      name: preset.name,
      category: preset.category,
      color: preset.color ?? null,
      variant: preset.variant ?? null,
      grams: heard.grams,
      ...macrosFor(preset.per100, heard.grams),
    });
  }
  return { items, meal: parsed.meal, unknown };
}

const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);

/** Calories and macros of a list of plate items, plus how much of the calories each macro gives. */
export function totalsOf(items) {
  const totals = {
    calories: Math.round(sum(items, 'calories')),
    protein: Math.round(sum(items, 'protein') * 10) / 10,
    carbs: Math.round(sum(items, 'carbs') * 10) / 10,
    fat: Math.round(sum(items, 'fat') * 10) / 10,
  };
  return { ...totals, share: energySplit(totals) };
}
