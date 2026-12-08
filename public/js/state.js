// State shared by the screens, plus a tiny event bus so screens do not import each other.
//
// Events: 'mutated' (meals changed), 'settings-changed' (a setting changed), 'data-imported' and
// 'data-erased' (the device's data was replaced or erased), 'backup-made', 'open-sheet', 'sign-out',
// 'preview-meal' (a planned meal was picked in the calendar: show it on the plate, see-through).

import { sumMacros } from './data/records.js';
import { DEFAULT_SETTINGS } from './data/settings.js';
import { isTodaysMeal } from './format.js';

export { DEFAULT_SETTINGS };

export const state = {
  user: null,    // { accountId, displayName }: the name is read from this device, never from the server
  settings: { ...DEFAULT_SETTINGS, servings: {} },
  data: null,    // what the home plate shows (today's foods, or the next planned meal)
  preview: null, // a planned meal picked in the calendar: shown on the plate, see-through, until dismissed or eaten
  scene: null,   // the 3D plate, or null when WebGL is unavailable
};

const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

const NOTHING = { calories: 0, protein: 0, carbs: 0, fat: 0 };

/**
 * A planned meal on the plate. Each of its foods is see-through (`ghost`) and knows its place in the meal
 * (`mealId`, `mealIndex`) so it can be confirmed as eaten on its own. A meal planned for today sits beside what
 * was already eaten today (solid), so as foods are confirmed one by one the plate fills in.
 */
function plannedView(meal, previewed, eatenToday) {
  const eaten = isTodaysMeal(meal) ? eatenToday : [];
  const rest = meal.items.map((item, mealIndex) => ({ ...item, ghost: true, mealId: meal.id, mealIndex }));
  const items = [...eaten, ...rest];
  return {
    mode: 'planned', previewed, meal, items, eatenCount: eaten.length,
    totals: eaten.length ? sumMacros(items) : meal.totals,
  };
}

/**
 * What the plate is showing right now:
 *   mode 'eaten'   - today's foods (solid)
 *   mode 'planned' - a planned meal: the foods not eaten yet are see-through (`items` with `ghost: true`); the one
 *                    picked in the calendar (`previewed`), or the next one. `eatenCount` solid foods come first.
 *   mode 'empty'   - nothing
 * `meal` is the planned meal when there is one; `items` and `totals` are what is on the plate.
 */
export function plateView() {
  const d = state.data;
  if (state.preview) return plannedView(state.preview, true, d?.eaten ?? []);
  if (!d) return { mode: 'empty', previewed: false, meal: null, items: [], eatenCount: 0, totals: NOTHING };
  if (d.mode === 'eaten') return { mode: 'eaten', previewed: false, meal: null, items: d.eaten, eatenCount: d.eaten.length, totals: d.totals };
  if (d.mode === 'planned') return plannedView(d.next, false, d.eaten);
  return { mode: 'empty', previewed: false, meal: null, items: [], eatenCount: 0, totals: NOTHING };
}

/** Foods drawn on the plate right now (the plate holds nine). */
export const plateItems = () => plateView().items.slice(-9);
