// The live demo in the home page's "give your own foods a look" section. A food of your own is typed in, and the
// look picker (the app's own, model-carousel.js) is turned with the arrow keys and the group chips until it
// shows the model that suits the food; "Use this look" puts it on the form and on a real 3D plate.
// It plays through four sample foods by itself, starting when first looked at. The moment a visitor touches the
// picker (swipe, drag, arrow keys, buttons) or the form, it is theirs. Nothing is saved: this is a demonstration.

import { createModelCarousel } from '../model-carousel.js';
import {
  DEFAULT_LOOK, MODEL_CHOICES, MODEL_GROUPS, colorOfChoice, sampleGrams,
} from '../model-choices.js';
import { flatPlate } from './flat-plate.js';
import { EXAMPLES, lookIndex, routeTo } from './model-demo-data.js';
import { typeInto, wait } from './typewriter.js';

const $ = (selector) => document.querySelector(selector);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const HOLD_MS = 3800; // how long a finished food stays before the next one

/** The food on the plate. Its name is not part of it (the plate does not show names), so only a new look redraws it. */
const plateItem = (look) => ({
  id: 'demo-own', name: 'Your food', category: look.category, color: look.color, variant: look.variant, grams: sampleGrams(look), calories: 0, protein: 0, carbs: 0, fat: 0,
});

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

export async function initModelDemo({ seen = Promise.resolve(), load3d = Promise.resolve() } = {}) {
  const root = $('#model-demo');
  if (!root) return;
  const plateBox = $('#md-plate');
  const cap = $('#md-cap');
  const nameInput = $('#md-name');
  const looksButton = $('#md-looks');
  const dot = $('#md-dot');
  const looksName = $('#md-looks-name');
  const useButton = $('#md-use');
  const pop = $('#md-pop');
  const status = $('#md-status');
  const replay = $('#md-replay');
  const buttons = [...$('#md-buttons').querySelectorAll('.try-btn')];

  let applied = DEFAULT_LOOK; // the look the form and the plate wear
  let example = null;         // the sample food on show
  let playing = false;        // a food is part-way through being added
  let engaged = false;        // the visitor has touched the demo
  let run = null;             // AbortController of the play-through under way
  let view = null;            // the 3D plate, once it is ready

  /* ------------------------------------------------------------ painting */

  const say = (value) => { status.textContent = value; };
  const paintCap = () => { cap.textContent = `${nameInput.value.trim() || 'Your food'} · drawn as ${applied.name}`; };

  /** The form, the caption and the plate wear `applied`. */
  function paint() {
    dot.style.setProperty('--dot', colorOfChoice(applied));
    looksName.textContent = applied.name;
    paintCap();
    if (view) view.setItems([plateItem(applied)]);
    else plateBox.replaceChildren(flatPlate([plateItem(applied)], { label: 'Your food on a plate' }));
  }

  const apply = (look) => { applied = look; paint(); };

  /** A new food: an empty form, and the picker back on Plain mound, as a new custom food starts in the app. */
  function fresh() {
    nameInput.value = '';
    carousel.goTo(0, { instant: true, silent: true });
    apply(DEFAULT_LOOK);
  }

  /** A food shown finished, all at once (no motion): what an interrupted or reduced-motion visit shows. */
  function settle(ex) {
    example = ex;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent.trim() === ex.button));
    nameInput.value = ex.name;
    const index = lookIndex(ex);
    carousel.goTo(index, { instant: true, silent: true });
    apply(MODEL_CHOICES[index]);
    say(`${ex.name} is drawn as ${applied.name}.`);
  }

  const press = async (button, signal) => {
    button.classList.add('pressed');
    await wait(260, signal);
    button.classList.remove('pressed');
  };

  /* ------------------------------------------------------- the look picker */

  const carousel = createModelCarousel({
    choices: MODEL_CHOICES, groups: MODEL_GROUPS, index: 0, active: false, load3d, label: 'Looks for your food', onUser: () => takeOver(),
  });
  $('#md-carousel').append(carousel.el);
  const chips = [...carousel.el.querySelectorAll('.mc-chip')];

  /* ---------------------------------------------------------- playing a food */

  /**
   * One food, start to finish: a new form, the name typed, the picker opened, the ring turned the way a person
   * would turn it (arrow keys, and a group chip for a long way), "Use this look". A visitor's pick (the Try
   * buttons) goes through it faster. Every pause ends the moment `signal` aborts.
   */
  async function play(ex, signal, { fast = false } = {}) {
    const step = async (ms) => { await wait(fast ? Math.round(ms / 3) : ms, signal); return !signal.aborted; };
    playing = true;
    example = ex;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent.trim() === ex.button));
    fresh();
    say('Adding a food of your own. First its name.');
    if (!(await step(700))) return;
    await typeInto(nameInput, ex.name, { cps: fast ? 60 : 13, signal, onChar: paintCap });
    if (signal.aborted || !(await step(700))) return;

    say('“Looks like” opens the look picker.');
    await press(looksButton, signal);
    if (signal.aborted) return;
    pop.classList.add('live');
    say('Turning the ring with the arrow keys…');
    if (!(await step(500))) return;
    const target = lookIndex(ex);
    for (const move of routeTo(carousel.index, target)) {
      if (move.chip !== undefined) {
        say('A long way round: jump with a group.');
        await press(chips[move.chip], signal);
        if (signal.aborted) return;
        carousel.goTo(MODEL_GROUPS[move.chip].start);
      } else {
        carousel.flashKey(move.key);
        carousel.step(move.key);
      }
      if (!(await step(560))) return;
    }
    say(`${MODEL_CHOICES[target].name} suits it. Use this look.`);
    if (!(await step(800))) return;
    await press(useButton, signal);
    if (signal.aborted) return;
    apply(carousel.choice);
    pop.classList.remove('live');
    say(`${ex.name} is now drawn as ${applied.name}, here and everywhere it appears.`);
    playing = false;
  }

  /** Ends the play-through under way; a food caught half-typed is shown finished, so nothing is left half-done. */
  function abortRun() {
    if (run) { run.abort(); run = null; }
    pop.classList.remove('live');
    for (const b of [...buttons, ...chips, looksButton, useButton]) b.classList.remove('pressed');
    if (playing) {
      playing = false;
      if (example) { nameInput.value = example.name; paintCap(); }
    }
  }

  async function autoplay() {
    abortRun();
    replay.hidden = true;
    const controller = new AbortController();
    run = controller;
    const { signal } = controller;
    await Promise.race([carousel.ready, wait(7000, signal)]); // the first food starts when the ring is drawn
    for (let i = 0; !signal.aborted; i += 1) {
      await play(EXAMPLES[i % EXAMPLES.length], signal);
      if (signal.aborted) return;
      await wait(HOLD_MS, signal);
    }
  }

  /** The visitor touched the demo: it stops playing by itself. */
  function takeOver() {
    engaged = true;
    if (!run) return;
    abortRun();
    replay.hidden = false;
  }

  /* ----------------------------------------------------------- the visitor's turn */

  nameInput.addEventListener('input', () => { takeOver(); paintCap(); });
  nameInput.addEventListener('focus', takeOver);
  useButton.addEventListener('pointerdown', takeOver);
  useButton.addEventListener('click', () => {
    takeOver();
    apply(carousel.choice);
    say(`${applied.name} is used. Turn the ring to try another.`);
  });
  looksButton.addEventListener('click', () => {
    takeOver();
    pop.classList.add('live');
    setTimeout(() => pop.classList.remove('live'), 1400);
    carousel.focus();
    say('Turn the ring, then press “Use this look”.');
  });

  // The four buttons are in the page itself (so the card is its full size from the first paint); their wording is
  // the EXAMPLES list, which a test keeps in step with the page.
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const ex = EXAMPLES.find((e) => e.button === button.textContent.trim());
      if (!ex) return;
      engaged = true;
      abortRun();
      if (reduceMotion()) { settle(ex); return; }
      replay.hidden = false;
      const controller = new AbortController();
      run = controller;
      play(ex, controller.signal, { fast: true }).then(() => { if (run === controller) run = null; });
    });
  }
  replay.addEventListener('click', () => { engaged = true; autoplay(); });

  /* ----------------------------------------------------------------- start */

  paint();
  say('A food of your own starts as a plain mound. Pick a look for it.');

  // Out of sight nothing is drawn (the ring, the plate), so the demo costs almost nothing until it is scrolled to.
  // (Several reports can arrive together when the page was busy; the last one is how things are now.)
  new IntersectionObserver((entries) => {
    const onScreen = entries.at(-1).isIntersecting;
    carousel.setActive(onScreen);
    view?.setOnScreen(onScreen);
  }, { rootMargin: '120px 0px' }).observe(root);

  if (reduceMotion()) {
    replay.hidden = true;
    settle(EXAMPLES[0]);
  } else {
    seen.then(() => { if (!engaged && !run) autoplay(); });
  }

  // The 3D plate, when its turn comes (the ring does the same through `load3d`).
  await load3d;
  const real = await plateView(plateBox);
  if (!real) return; // no 3D here: the flat plate stays
  view = real;
  view.setLayout({ top: 56, bottom: 0 }); // room above the plate for a tall glass
  view.setAppearance({ plate: 'classic', spin: true });
  view.setItems([plateItem(applied)]);
  new IntersectionObserver((entries) => view.setOnScreen(entries.at(-1).isIntersecting), { rootMargin: '120px 0px' }).observe(root);
}
