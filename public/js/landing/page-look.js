// The home page's own look. What a visitor picks in "make it yours" (theme, accent, background, plate)
// is applied to the whole page, not just the little phone: the page's colors are the same tokens the app
// uses (data-theme / data-accent / data-bg on <html>), and the plate style goes to every plate on the page.
// It is remembered for this tab only (sessionStorage), and never written to the app's saved look.

import {
  ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES,
} from '../appearance.js';

const KEY = 'mp-home-look';
const listeners = new Set();
let current = null;

/** True for a look made only of choices the app offers. */
export const validLook = (look) => Boolean(look)
  && THEMES.some((t) => t.id === look.theme)
  && ACCENTS.some((a) => a.id === look.accent)
  && BACKGROUNDS.some((b) => b.id === look.background)
  && Object.hasOwn(PLATE_STYLES, look.plate);

function paint(look) {
  const root = document.documentElement;
  root.dataset.theme = look.theme;
  root.dataset.accent = look.accent;
  root.dataset.bg = look.background;
  // The flat plates (tour, closing picture) read these; the 3D plate is told through the listeners.
  const plate = PLATE_STYLES[look.plate];
  root.style.setProperty('--fp-dish', plate.plate);
  root.style.setProperty('--fp-rim', plate.rim);
  root.style.setProperty('--fp-well', `color-mix(in srgb, ${plate.plate} 92%, #000)`);
  for (const listener of listeners) listener(look);
}

/** The page's look right now, or null while it is still the app's remembered one. */
export const pageLook = () => current;

/** Calls `listener(look)` now (if a look was picked) and on every later change. */
export function onPageLook(listener) {
  listeners.add(listener);
  if (current) listener(current);
}

/** Puts the visitor's choice on the whole page. Browsers that can cross-fade the page do (not with reduced motion). */
export function setPageLook(look) {
  if (!validLook(look)) return;
  current = { theme: look.theme, accent: look.accent, background: look.background, plate: look.plate };
  try { sessionStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode: it lasts until the page is reloaded */ }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.startViewTransition && !reduce) {
    const transition = document.startViewTransition(() => paint(current));
    // A quick second pick cuts the first fade short; that is expected, not an error.
    for (const promise of [transition.ready, transition.finished, transition.updateCallbackDone]) promise.catch(() => {});
  } else {
    paint(current);
  }
}

/** On load: puts back what was picked earlier in this tab. */
export function restorePageLook() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (validLook(saved)) {
      current = saved;
      paint(saved);
    }
  } catch { /* nothing saved, or storage is blocked */ }
  return current;
}
