// "Make it yours": a phone showing the app's home screen, with the same choices the Settings screen
// offers (theme, accent, background, plate). It changes the phone live, and cycles through a few
// ready-made looks by itself until a visitor picks something.

import { h } from '../dom.js';
import {
  ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES,
} from '../appearance.js';
import { itemsFromPhrase, totalsOf } from './demo-meals.js';
import { flatPlate } from './flat-plate.js';
import { LOOKS, nextLook } from './look-presets.js';

const CYCLE_MS = 4200;
const $ = (selector) => document.querySelector(selector);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function createView(box) {
  try {
    const { createPlateScene } = await import('../plate.js');
    const scene = createPlateScene(box, { embedded: true });
    if (scene) return scene;
  } catch (err) {
    console.warn('3D plate unavailable on the home page', err);
  }
  return {
    setItems(items) { box.replaceChildren(flatPlate(items, { label: 'A plate in the chosen colors' })); },
    setAppearance() {}, setLayout() {}, setPaused() {},
  };
}

/** A round button for the swatch rows (same markup and styling as the Settings screen). */
function swatch({ label, chipClass, attrs = {}, vars = {}, onPick }) {
  const chip = h('span', { class: `swatch-chip ${chipClass}`, ...attrs });
  for (const [name, value] of Object.entries(vars)) chip.style.setProperty(name, value);
  const button = h('button', { class: 'swatch', type: 'button', 'aria-pressed': 'false' }, chip, h('span', { class: 'swatch-label', text: label }));
  button.addEventListener('click', onPick);
  return button;
}

export async function initLookDemo() {
  const phone = $('#look-phone');
  if (!phone) return;
  const view = await createView($('#look-plate'));
  let onScreen = false;
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; view.setPaused(!onScreen); }, { threshold: 0.1 }).observe(phone);

  const { items } = itemsFromPhrase('salmon, sweet potato, broccoli and a glass of milk for dinner');
  view.setItems(items);
  view.setLayout?.({ top: 150, bottom: 86 });
  $('#look-sub').textContent = `${items.length} items · ${totalsOf(items).calories} kcal so far`;

  const look = { ...LOOKS[0] };
  let presetIndex = 0;
  let touched = false;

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
    LOOKS.forEach((preset, i) => {
      const same = ['theme', 'accent', 'background', 'plate'].every((k) => preset[k] === look[k]);
      pressed.preset[i].setAttribute('aria-pressed', String(same));
    });

    if (flash && !reduceMotion()) {
      phone.classList.remove('flash');
      void phone.offsetWidth; // restart the animation
      phone.classList.add('flash');
    }
  }

  /** The visitor picked something: the cycling stops for good. */
  function choose(next) {
    touched = true;
    apply(next);
  }

  apply(look, { flash: false });

  /* -------------------------------------------------------------- the self-cycling */

  if (!reduceMotion()) {
    setInterval(() => {
      if (touched || !onScreen) return;
      presetIndex = nextLook(presetIndex);
      apply(LOOKS[presetIndex]);
    }, CYCLE_MS);
  }
}
