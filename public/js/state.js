// State shared by the screens, plus a tiny event bus so screens do not import each other.
//
// Events: 'mutated' (meals changed), 'settings-changed' (a setting changed), 'data-imported' and
// 'data-erased' (the device's data was replaced or erased), 'backup-made', 'open-sheet', 'sign-out',
// 'preview-meal' (a planned meal was picked in the calendar: show it on the plate, see-through).

import { DEFAULT_SETTINGS } from './data/settings.js';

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
 * What the plate is showing right now:
 *   mode 'eaten'   - today's foods (solid)
 *   mode 'planned' - a planned meal (see-through): the one picked in the calendar (`previewed`), or the next one
 *   mode 'empty'   - nothing
 * `meal` is the planned meal when there is one; `items` and `totals` are what is on the plate.
 */
export function plateView() {
  const d = state.data;
  if (state.preview) {
    const meal = state.preview;
    return { mode: 'planned', previewed: true, meal, items: meal.items, totals: meal.totals };
  }
  if (!d) return { mode: 'empty', previewed: false, meal: null, items: [], totals: NOTHING };
  if (d.mode === 'eaten') return { mode: 'eaten', previewed: false, meal: null, items: d.eaten, totals: d.totals };
  if (d.mode === 'planned') return { mode: 'planned', previewed: false, meal: d.next, items: d.next.items, totals: d.next.totals };
  return { mode: 'empty', previewed: false, meal: null, items: [], totals: NOTHING };
}

/** Foods drawn on the plate right now (the plate holds nine). */
export const plateItems = () => plateView().items.slice(-9);
