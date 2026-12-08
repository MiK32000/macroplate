// State shared by the screens, plus a tiny event bus so screens do not import each other.
//
// Events: 'mutated' (meals changed), 'settings-changed' (a setting changed), 'data-imported' and
// 'data-erased' (the device's data was replaced or erased), 'backup-made', 'open-sheet', 'sign-out',
// 'preview-meal' (a planned meal was picked in the calendar: show it on the plate, see-through).

import { sumMacros } from './data/records.js';
import { DEFAULT_SETTINGS } from './data/settings.js';

export { DEFAULT_SETTINGS };

export const state = {
  user: null,    // { accountId, displayName }: the name is read from this device, never from the server
  settings: { ...DEFAULT_SETTINGS, servings: {} },
  data: null,    // what the home plate shows (today's foods, and the planned meals still to eat)
  preview: null, // a planned meal picked in the calendar: shown on the plate, see-through, until dismissed or eaten
  scene: null,   // the 3D plate, or null when WebGL is unavailable
};

const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

const NOTHING = { calories: 0, protein: 0, carbs: 0, fat: 0 };

/**
 * Planned meals on the plate. Each of their foods is see-through (`ghost`) and knows its meal (`mealId`, `mealName`,
 * `mealAt`) and its place in it (`mealIndex`), so it can be confirmed as eaten on its own. Foods already eaten today
 * are solid and come first: whatever is logged, the planned foods stay, and the plate fills in as they are confirmed.
 * `main` is the meal the heading talks about (the one picked in the calendar, else the first).
 */
function plannedView(meals, previewed, eaten, main = meals[0]) {
  const rest = meals.flatMap((meal) => meal.items.map((item, mealIndex) => ({
    ...item, ghost: true, mealId: meal.id, mealName: meal.name, mealAt: meal.scheduledAt, mealIndex,
  })));
  const items = [...eaten, ...rest];
  return {
    mode: 'planned', previewed, meal: main, meals, items, eatenCount: eaten.length,
    totals: sumMacros(items),
  };
}

/**
 * What the plate is showing right now:
 *   mode 'eaten'   - today's foods (solid) and nothing planned
 *   mode 'planned' - planned meals: their foods not eaten yet are see-through (`items` with `ghost: true`), after the
 *                    `eatenCount` solid foods eaten today. All of today's planned meals (even one whose time has passed
 *                    and is not confirmed), and nothing planned for a later day (tomorrow's meal waits for tomorrow);
 *                    a meal picked in the calendar (`previewed`) is shown as well.
 *   mode 'empty'   - nothing
 * `meal` is the planned meal the heading is about; `items` and `totals` are everything on the plate.
 */
export function plateView() {
  const d = state.data;
  const eaten = d?.eaten ?? [];
  let meals = d?.planned ?? []; // the meals planned for today (the data layer leaves out later days)
  if (state.preview && !meals.some((meal) => meal.id === state.preview.id)) {
    meals = [...meals, state.preview].sort((a, b) => a.scheduledAt - b.scheduledAt);
  }
  if (meals.length) return plannedView(meals, Boolean(state.preview), eaten, state.preview ?? meals[0]);
  if (!eaten.length) return { mode: 'empty', previewed: false, meal: null, meals: [], items: [], eatenCount: 0, totals: NOTHING };
  return { mode: 'eaten', previewed: false, meal: null, meals: [], items: eaten, eatenCount: eaten.length, totals: d.totals };
}
/** Foods drawn on the plate right now (the plate holds nine). */
export const plateItems = () => plateView().items.slice(-9);
