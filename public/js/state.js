// State shared by the screens, plus a tiny event bus so screens do not import each other.
//
// Events: 'mutated' (meals changed), 'settings-changed' (a setting changed), 'data-imported' and
// 'data-erased' (the device's data was replaced or erased), 'backup-made', 'open-sheet', 'sign-out'.

import { DEFAULT_SETTINGS } from './data/settings.js';

export { DEFAULT_SETTINGS };

export const state = {
  user: null,    // { accountId, displayName }: the name is read from this device, never from the server
  settings: { ...DEFAULT_SETTINGS, servings: {} },
  data: null,    // what the home plate shows (today's foods, or the next planned meal)
  scene: null,   // the 3D plate, or null when WebGL is unavailable
};

const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));

/** Foods shown on the plate right now: today's meals, or the next planned meal. */
export function plateItems() {
  const d = state.data;
  if (!d) return [];
  if (d.mode === 'eaten') return d.eaten.slice(-9);
  if (d.mode === 'planned') return d.next.items.slice(-9);
  return [];
}
