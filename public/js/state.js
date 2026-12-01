// State shared by the screens, plus a tiny event bus so screens do not import each other.

export const DEFAULT_SETTINGS = {
  theme: 'auto', accent: 'green', plate: 'classic', background: 'soft', spin: true, hints: true,
  calorieLimit: 2000, weekStart: 0, swipe: 'arrows', servings: {},
};

export const state = {
  user: null,
  settings: { ...DEFAULT_SETTINGS },
  data: null,    // latest /api/plate response (what the home plate shows)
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
