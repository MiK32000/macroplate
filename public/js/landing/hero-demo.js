// The live demo in the home page's hero: a sentence is typed (or dictated), goes through the app's own
// voice parser, the foods drop onto the real 3D plate, and the calories and macros count up beside it.
// It plays a day of meals by itself; the moment a visitor touches the box it becomes theirs to type in.
// The plate is made as soon as the page loads; the day of meals begins the first time the demo is looked
// at (`seen`) and then never pauses, on screen or off.

import { h } from '../dom.js';
import { colorOf } from '../format.js';
import {
  DAILY_LIMIT, HERO_PHRASES, TRY_PHRASES, itemsFromPhrase, totalsOf,
} from './demo-meals.js';
import { flatPlate } from './flat-plate.js';
import { onPageLook } from './page-look.js';
import { eraseFrom, typeInto, wait } from './typewriter.js';

const RING_LENGTH = 2 * Math.PI * 52;
const MEAL_HOLD_MS = 4800;
const REST_HINT = 'This is the same voice entry you get in the app.';

const $ = (selector) => document.querySelector(selector);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t) => 1 - (1 - t) ** 3;

/** The 3D plate, or (when this device cannot draw one) a flat picture with the same methods. */
async function createView(box) {
  try {
    const { createPlateScene } = await import('../plate.js');
    const scene = createPlateScene(box, { embedded: true });
    if (scene) return scene;
  } catch (err) {
    console.warn('3D plate unavailable on the home page', err);
  }
  return {
    setItems(items) { box.replaceChildren(flatPlate(items, { label: 'A plate with the foods typed below' })); },
    setAppearance() {}, setOnScreen() {}, setPaused() {},
  };
}

/**
 * `seen`: settles the first time the demo is on screen. `mayStart`: settles when the page's other heavy
 * start-up work (the other 3D plate) is done, so that work happens while nothing is moving, not mid-sentence.
 * The self-playing day begins when both have settled.
 */
export async function initHeroDemo({ seen = Promise.resolve(), mayStart = Promise.resolve() } = {}) {
  const stage = $('#demo');
  if (!stage) return;
  const input = $('#say-input');
  const form = $('#say-form');
  const hint = $('#say-hint');
  const badge = $('#demo-badge');
  const chips = $('#demo-chips');
  const replay = $('#demo-replay');
  const ring = $('#demo-ring');
  const kcalEl = $('#demo-kcal');
  const macros = ['p', 'c', 'f'].map((k) => ({
    key: { p: 'protein', c: 'carbs', f: 'fat' }[k],
    grams: $(`#demo-${k}`), bar: $(`#demo-bar-${k}`), pct: $(`#demo-pct-${k}`),
  }));

  const view = await createView($('#hero-plate'));

  // Out of sight the plate keeps playing but is not drawn, so it is in step again when scrolled back to.
  new IntersectionObserver(([entry]) => view.setOnScreen?.(entry.isIntersecting), { rootMargin: '120px 0px' }).observe(stage);
  // If the visitor picked a look further down, the plate here wears that plate style too.
  onPageLook((look) => view.setAppearance?.({ plate: look.plate, spin: true }));

  /* ----------------------------------------------------------- showing a plate */

  let shown = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  let tween = 0;

  function paintNumbers() {
    kcalEl.textContent = Math.round(shown.kcal).toLocaleString();
    for (const m of macros) m.grams.textContent = `${Math.round(shown[m.key])} g`;
  }

  function countTo(target) {
    cancelAnimationFrame(tween);
    if (reduceMotion()) { shown = { ...target }; paintNumbers(); return; }
    const from = { ...shown };
    const start = performance.now();
    const step = (now) => {
      const k = easeOut(Math.min(1, (now - start) / 900));
      for (const key of Object.keys(target)) shown[key] = from[key] + (target[key] - from[key]) * k;
      paintNumbers();
      if (k < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  }

  /** `baseKcal`: what the earlier meals of the day already added, for the calorie ring. */
  function show({ items, meal, unknown }, { baseKcal = 0 } = {}) {
    view.setItems(items);
    const totals = totalsOf(items);
    const day = baseKcal + totals.calories;

    badge.textContent = meal ?? 'Your plate';
    badge.dataset.mode = items.length ? 'eaten' : 'empty';

    const frac = Math.min(day / DAILY_LIMIT, 1);
    ring.style.strokeDasharray = `${frac * RING_LENGTH} ${RING_LENGTH}`;
    ring.style.opacity = day > 0 ? '1' : '0'; // a round cap would otherwise leave a dot at the top
    ring.classList.toggle('over', day > DAILY_LIMIT);
    countTo({ kcal: day, protein: totals.protein, carbs: totals.carbs, fat: totals.fat });
    for (const m of macros) {
      const share = totals.share[m.key];
      m.bar.style.setProperty('--w', `${Math.round(share * 100)}%`);
      m.pct.textContent = items.length ? `${Math.round(share * 100)}%` : '0%';
    }

    chips.replaceChildren(...chipNodes(items));
  }

  const chipNodes = (items) => items.map((item, i) => h('li', { style: { '--i': String(i) } },
    h('i', { class: 'dot', style: { '--dot': colorOf(item) } }),
    item.name, h('small', { text: `${item.calories} kcal` })));

  /**
   * Keeps room for the tallest set of chips any of the sentences below will make (it depends on the width
   * of the screen), so the card, and the page around it, never changes height as the meals change.
   */
  function reserveChipRoom() {
    const before = [...chips.childNodes];
    chips.style.removeProperty('min-height');
    let tallest = 0;
    for (const phrase of [...HERO_PHRASES, ...TRY_PHRASES]) {
      chips.replaceChildren(...chipNodes(itemsFromPhrase(phrase).items));
      tallest = Math.max(tallest, chips.offsetHeight);
    }
    chips.replaceChildren(...before);
    chips.style.setProperty('min-height', `${tallest}px`);
  }

  const empty = { items: [], meal: null, unknown: [] };
  show(empty);
  reserveChipRoom();
  let reservedFor = stage.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(stage.clientWidth - reservedFor) < 2) return;
    reservedFor = stage.clientWidth;
    reserveChipRoom();
  }).observe(stage);

  /* ------------------------------------------------------------------ the sentence box */

  const say = form;
  const typing = (on) => say.classList.toggle('typing', on);
  let auto = null; // AbortController of the running demo

  function stopAuto() {
    if (!auto) return;
    auto.abort();
    auto = null;
    typing(false);
    replay.hidden = false;
  }

  /** Plate items change only at a comma and at the end of the sentence, so a food appears once it is fully said. */
  async function playMeal(phrase, base, signal) {
    typing(true);
    let lastShown = '';
    const update = (text) => {
      const part = itemsFromPhrase(text);
      const key = part.items.map((i) => i.id).join();
      if (key === lastShown) return;
      lastShown = key;
      show(part, { baseKcal: base });
    };
    await typeInto(input, phrase, { signal, cps: 30, onChar: (text) => { if (text.endsWith(',')) update(text); } });
    typing(false);
    if (signal.aborted) return 0;
    const result = itemsFromPhrase(phrase);
    show(result, { baseKcal: base });
    return totalsOf(result.items).calories;
  }

  async function autoplay() {
    stopAuto();
    replay.hidden = true;
    hint.textContent = REST_HINT;
    const controller = new AbortController();
    auto = controller;
    const { signal } = controller;
    input.value = '';
    show(empty);
    await wait(700, signal);
    while (!signal.aborted) {
      let base = 0;
      for (const phrase of HERO_PHRASES) {
        const added = await playMeal(phrase, base, signal);
        if (signal.aborted) return;
        base += added;
        await wait(MEAL_HOLD_MS, signal);
        if (signal.aborted) return;
        await eraseFrom(input, { signal });
      }
      await wait(1200, signal);
      if (signal.aborted) return;
      show(empty);
      await wait(700, signal);
    }
  }

  /* ------------------------------------------------------------ the visitor takes over */

  function explain(result, text) {
    if (!text.trim()) return 'Type a few foods, like “two eggs and toast”.';
    if (result.items.length && !result.unknown.length) {
      return `Heard ${result.items.length === 1 ? 'one food' : `${result.items.length} foods`}. Drag the plate to turn it.`;
    }
    const missed = result.unknown.find((u) => /\(/.test(u));
    if (missed) return `Restaurant dishes like “${missed.replace(/\s*\(.*\)/, '')}” are looked up online inside the app.`;
    if (result.items.length) return `Heard ${result.items.length} food${result.items.length === 1 ? '' : 's'}, but not “${result.unknown[0]}”.`;
    return 'I did not catch a food. Try “two eggs and toast”.';
  }

  function showTyped(text) {
    const result = itemsFromPhrase(text);
    show(result);
    hint.textContent = explain(result, text);
  }

  let debounce = 0;
  input.addEventListener('input', () => {
    stopAuto();
    clearTimeout(debounce);
    debounce = setTimeout(() => showTyped(input.value), 220);
  });
  // Touching the box is enough: the demo must never type over what a visitor is writing.
  input.addEventListener('focus', stopAuto);
  input.addEventListener('pointerdown', stopAuto);
  form.addEventListener('submit', (event) => { event.preventDefault(); showTyped(input.value); input.blur(); });

  // The three buttons are in the page itself (so the card is its full size from the first paint); their
  // wording is the TRY_PHRASES list, which a test keeps in step with the page.
  for (const button of document.querySelectorAll('#try-buttons .try-btn')) {
    const phrase = button.textContent.trim();
    button.addEventListener('click', async () => {
      stopAuto();
      clearTimeout(debounce);
      input.value = '';
      typing(true);
      await typeInto(input, phrase, { cps: 70, instant: reduceMotion() });
      typing(false);
      showTyped(phrase);
    });
  }

  replay.addEventListener('click', autoplay);

  if (reduceMotion()) {
    // No moving demo: show the first meal and leave the box to the visitor.
    input.value = HERO_PHRASES[0];
    show(itemsFromPhrase(HERO_PHRASES[0]));
    replay.hidden = true;
  } else {
    Promise.all([seen, mayStart]).then(() => {
      // (A visitor who already started typing keeps the box.)
      if (!input.value && document.activeElement !== input) autoplay();
    });
  }
}
