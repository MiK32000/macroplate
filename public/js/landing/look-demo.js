// "Make it yours": a phone showing the app's home screen, with the same choices the Settings screen
// offers (theme, accent, background, plate, and the quick looks). By itself it cycles the phone through a
// few ready-made looks (starting the first time it is looked at, and never pausing after that). The moment
// a visitor picks something the cycling stops and their choice is applied to the whole page, not only the phone.

import { h } from '../dom.js';
import {
  ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES,
} from '../appearance.js';
import { itemsFromPhrase, totalsOf } from './demo-meals.js';
import { flatPlate } from './flat-plate.js';
import { LOOKS, isLook, nextLook } from '../look-presets.js';
import { pageLook, setPageLook } from './page-look.js';

const CYCLE_MS = 4200;
const $ = (selector) => document.querySelector(selector);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A flat drawing of the plate. The phone has it from the start (so the section is never empty and never
 * changes size), and keeps it for good on a device that cannot draw the 3D plate.
 */
function flatView(box) {
  return {
    setItems(items) { box.replaceChildren(flatPlate(items, { label: 'A plate in the chosen colors' })); },
    setAppearance({ plate = 'classic' } = {}) {
      const style = PLATE_STYLES[plate] ?? PLATE_STYLES.classic;
      box.style.setProperty('--fp-dish', style.plate);
      box.style.setProperty('--fp-rim', style.rim);
      box.style.setProperty('--fp-well', `color-mix(in srgb, ${style.plate} 92%, #000)`);
    },
    setLayout() {}, setOnScreen() {}, setPaused() {},
  };
}

/** The real 3D plate, or null when this device cannot draw one. */
async function plateView(box) {
  try {
    const { createPlateScene } = await import('../plate.js');
    const flat = [...box.children];
    const scene = createPlateScene(box, { embedded: true }); // (adds its canvas next to the flat picture)
    if (scene) flat.forEach((el) => el.remove());
    return scene;
  } catch (err) {
    console.warn('3D plate unavailable on the home page', err);
    return null;
  }
}

/** A round button for the swatch rows (same markup and styling as the Settings screen). */
function swatch({ label, chipClass, attrs = {}, vars = {}, onPick }) {
  const chip = h('span', { class: `swatch-chip ${chipClass}`, ...attrs });
  for (const [name, value] of Object.entries(vars)) chip.style.setProperty(name, value);
  const button = h('button', { class: 'swatch', type: 'button', 'aria-pressed': 'false' }, chip, h('span', { class: 'swatch-label', text: label }));
  button.addEventListener('click', onPick);
  return button;
}

/**
 * Everything here is built at once (the controls, the flat plate), so the section has its full size from
 * the start. `load3d` is when the 3D plate may be made (the page makes its 3D pieces one at a time);
 * `seen` settles the first time the phone is on screen, and the self-cycling starts then and never pauses.
 * Resolves once the 3D plate (if this device has one) is in place.
 */
export async function initLookDemo({ seen = Promise.resolve(), load3d = Promise.resolve() } = {}) {
  const phone = $('#look-phone');
  if (!phone) return;
  const plateBox = $('#look-plate');
  let view = flatView(plateBox);

  const { items } = itemsFromPhrase('salmon, sweet potato, broccoli and a glass of milk for dinner');
  view.setItems(items);
  $('#look-sub').textContent = `${items.length} items · ${totalsOf(items).calories} kcal so far`;

  const look = { ...LOOKS[0] };
  let presetIndex = 0;
  let touched = false;
  const earlier = pageLook(); // a look picked earlier in this tab: the phone shows it, and there is no cycling
  if (earlier) {
    Object.assign(look, earlier);
    touched = true;
  }

  /* ------------------------------------------------------------------ controls */

  const pressed = { theme: {}, accent: {}, background: {}, plate: {}, preset: {} };

  const themeRow = $('#look-theme');
  for (const theme of THEMES.filter((t) => t.id !== 'auto')) {
    const button = h('button', { class: 'seg', type: 'button', text: theme.label, 'aria-pressed': 'false' });
    button.addEventListener('click', () => choose({ theme: theme.id }));
    themeRow.append(button);
    pressed.theme[theme.id] = button;
  }
  for (const accent of ACCENTS) {
    const button = swatch({ label: accent.label, chipClass: '', attrs: { 'data-accent': accent.id }, onPick: () => choose({ accent: accent.id }) });
    $('#look-accent').append(button);
    pressed.accent[accent.id] = button;
  }
  for (const bg of BACKGROUNDS) {
    const button = swatch({ label: bg.label, chipClass: 'bg-chip', attrs: { 'data-bg': bg.id }, onPick: () => choose({ background: bg.id }) });
    $('#look-bg').append(button);
    pressed.background[bg.id] = button;
  }
  for (const [id, style] of Object.entries(PLATE_STYLES)) {
    const button = swatch({
      label: style.label, chipClass: 'plate-chip', vars: { '--plate': style.plate, '--rim': style.rim }, onPick: () => choose({ plate: id }),
    });
    $('#look-plate-style').append(button);
    pressed.plate[id] = button;
  }
  LOOKS.forEach((preset, i) => {
    const dot = h('i');
    dot.style.setProperty('--a', PLATE_STYLES[preset.plate].rim);
    dot.style.setProperty('--b', PLATE_STYLES[preset.plate].plate);
    const button = h('button', { class: 'preset', type: 'button', 'aria-pressed': 'false' }, dot, preset.name);
    button.addEventListener('click', () => { presetIndex = i; choose(preset); });
    $('#look-presets').append(button);
    pressed.preset[i] = button;
  });

  /* ------------------------------------------------------------------ applying */

  function apply(next, { flash = true } = {}) {
    Object.assign(look, next);
    phone.dataset.theme = look.theme;
    phone.dataset.accent = look.accent;
    phone.dataset.bg = look.background;
    view.setAppearance?.({ plate: look.plate, spin: true });

    for (const [id, button] of Object.entries(pressed.theme)) button.setAttribute('aria-pressed', String(id === look.theme));
    for (const [id, button] of Object.entries(pressed.accent)) button.setAttribute('aria-pressed', String(id === look.accent));
    for (const [id, button] of Object.entries(pressed.background)) button.setAttribute('aria-pressed', String(id === look.background));
    for (const [id, button] of Object.entries(pressed.plate)) button.setAttribute('aria-pressed', String(id === look.plate));
    LOOKS.forEach((preset, i) => pressed.preset[i].setAttribute('aria-pressed', String(isLook(preset, look))));

    if (flash && !reduceMotion()) {
      phone.classList.remove('flash');
      void phone.offsetWidth; // restart the animation
      phone.classList.add('flash');
    }
  }

  /** The visitor picked something: the cycling stops for good, and the whole page wears the look. */
  function choose(next) {
    touched = true;
    apply(next);
    setPageLook(look);
  }

  apply(look, { flash: false });

  /* -------------------------------------------------------------- the self-cycling */

  // Starts when the phone is first looked at, then goes on whether or not it is in view.
  if (!reduceMotion()) {
    seen.then(() => {
      setInterval(() => {
        if (touched) return;
        presetIndex = nextLook(presetIndex);
        apply(LOOKS[presetIndex]);
      }, CYCLE_MS);
    });
  }

  /* ----------------------------------------------- the 3D plate, when its turn comes */

  await load3d;
  const real = await plateView(plateBox);
  if (!real) return; // no 3D here: the flat plate stays, and still wears the chosen plate style
  view = real;
  view.setItems(items);
  view.setLayout({ top: 150, bottom: 86 });
  view.setAppearance({ plate: look.plate, spin: true });
  // Out of sight the plate keeps turning but is not drawn (see plate.js); scrolled back to, it is in step.
  new IntersectionObserver(([entry]) => view.setOnScreen(entry.isIntersecting), { rootMargin: '120px 0px' }).observe(phone);
}
