// "Everything is one flick away": a map of the app's five views laid out the way the arrow keys reach
// them, a highlight that travels between them, and the key that is pressed to get there.
// The pictures are small flat drawings, so this section needs no 3D.

import { h, svg } from '../dom.js';
import { ACCENTS } from '../appearance.js';
import { itemsFromPhrase } from './demo-meals.js';
import { flatPlate } from './flat-plate.js';
import { wait } from './typewriter.js';

const STEP_MS = 3400;
const PAUSE_AFTER_CLICK_MS = 9000;

const VIEWS = {
  home: { title: 'Home', label: 'Home', text: 'Your plate in 3D: what you ate today, with your planned meals see-through beside it. Drag it to spin.' },
  up: { title: 'Item macros', label: 'Items', text: 'Press ↑ to look at one food at a time. The plate turns to it and zooms in, and ← → move to the next food.' },
  down: { title: 'Plate totals', label: 'Totals', text: 'Press ↓ for the whole plate: calories, macros, and a tab for vitamins and minerals.' },
  left: { title: 'Settings', label: 'Settings', text: 'Press ← to pick your look, your daily limit and your usual serving sizes.' },
  right: { title: 'Calendar', label: 'Calendar', text: 'Press → for a ring per day against your limit. Zoom from the week to the month to the year.' },
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
// Home, out to a view, back home, and round the compass.
const ROUTE = ['home', 'up', 'home', 'down', 'home', 'left', 'home', 'right'];

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A small ring whose arc fills when the tile it sits in is the active one. */
function miniRing(fraction, { size = 20, stroke = 3 } = {}) {
  const c = size / 2;
  const r = (size - stroke) / 2;
  const circle = (cls, extra = {}) => svg('circle', { class: cls, cx: c, cy: c, r, fill: 'none', 'stroke-width': stroke, ...extra });
  const fill = circle('ring-fill', { pathLength: 100, transform: `rotate(-90 ${c} ${c})` });
  fill.style.setProperty('--f', String(Math.round(fraction * 100)));
  return svg('svg', { class: 'ring', viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' }, circle('ring-track'), fill);
}

const bar = (cls, width) => {
  const fill = h('i');
  fill.style.setProperty('--w', width);
  return h('span', { class: `mini-bar ${cls}` }, fill);
};

function art(view, plateItems) {
  if (view === 'home') return [flatPlate(plateItems)];
  if (view === 'up') {
    return [
      h('span', { class: 'mini-title', text: 'Salmon' }),
      h('span', { class: 'mini-sub', text: '142 g · 293 kcal' }),
      bar('p', '78%'), bar('c', '8%'), bar('f', '52%'),
      h('span', { class: 'mini-dots' }, ...['#f08a6c', '#ed8b2d', '#2f7d32', '#efe9da'].map((c) => {
        const dot = h('i');
        dot.style.setProperty('--dot', c);
        return dot;
      })),
    ];
  }
  if (view === 'down') {
    const ring = miniRing(0.8, { size: 40, stroke: 6 });
    ring.setAttribute('class', 'ring mini-ring');
    return [ring, bar('p', '38%'), bar('c', '46%'), bar('f', '28%')];
  }
  if (view === 'left') {
    const dots = h('span', { class: 'mini-swatches' }, ...ACCENTS.map((a, i) => {
      const dot = h('i');
      dot.style.setProperty('--c1', ['#2e7d5b', '#2f6fb5', '#c2571a', '#7a4fb0', '#c2447a'][i]);
      return dot;
    }));
    const row = (text, cls) => h('span', { class: `mini-switch ${cls}` }, text, h('b'));
    return [dots, row('Hints', 'is-on'), row('Spin', 'later'), row('Limit', 'is-on')];
  }
  // calendar: five weeks of rings, some faded (nothing recorded)
  const levels = [0.9, 0.7, 0, 0.5, 1.15, 0.8, 0, 0.6, 0.95, 0.4, 0.75, 0.3, 0, 1.0, 0.65, 0.85, 0.55, 0.9, 0, 0.7];
  return [h('span', { class: 'mini-cal' }, ...levels.map((v) => {
    const ring = miniRing(Math.min(v, 1));
    if (v === 0) ring.classList.add('faded');
    return ring;
  }))];
}

/** `seen`: settles the first time the tour is on screen. The route starts then and never pauses again. */
export function initTour({ seen = Promise.resolve() } = {}) {
  const map = document.querySelector('#tour-map');
  if (!map) return;
  const focus = map.querySelector('#tour-focus');
  const side = document.querySelector('.tour-side');
  const titleEl = document.querySelector('#tour-title');
  const textEl = document.querySelector('#tour-text');
  const dotsEl = document.querySelector('#tour-dots');
  const keys = Object.fromEntries([...document.querySelectorAll('.keys .key')].map((k) => [k.dataset.key, k]));

  const plateItems = itemsFromPhrase('salmon, sweet potato, broccoli and a glass of milk for dinner').items;
  const tiles = {};
  const dots = {};
  for (const [id, view] of Object.entries(VIEWS)) {
    const tile = h('button', { class: 'tile', type: 'button', 'data-view': id, 'aria-label': `${view.title}: ${view.text}` },
      h('span', { class: 'tile-label', text: view.label }),
      h('span', { class: 'tile-art' }, ...art(id, plateItems)));
    tile.addEventListener('click', () => { pauseAuto(); goTo(id, { press: false }); });
    map.append(tile);
    tiles[id] = tile;

    const dot = h('button', { class: 'tour-dot', type: 'button', 'aria-label': view.title });
    dot.addEventListener('click', () => { pauseAuto(); goTo(id, { press: false }); });
    dotsEl.append(dot);
    dots[id] = dot;
  }
  map.append(focus); // keeps the highlight above the tiles

  let current = null;

  function placeFocus() {
    const tile = tiles[current];
    if (!tile) return;
    const mapBox = map.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    focus.style.width = `${tile.offsetWidth}px`;
    focus.style.height = `${tile.offsetHeight}px`;
    focus.style.transform = `translate(${box.left - mapBox.left - map.clientLeft}px, ${box.top - mapBox.top - map.clientTop}px)`;
    map.classList.add('ready');
  }

  async function pressKey(name) {
    const key = keys[name];
    if (!key) return;
    key.classList.add('down');
    await wait(380);
    key.classList.remove('down');
  }

  /** `press`: show which arrow key gets you there (when the route is playing by itself). */
  function goTo(id, { press = true } = {}) {
    const previous = current;
    current = id;
    for (const [name, tile] of Object.entries(tiles)) tile.classList.toggle('on', name === id);
    for (const [name, dot] of Object.entries(dots)) dot.setAttribute('aria-current', String(name === id));
    placeFocus();

    side.classList.add('swap');
    setTimeout(() => {
      titleEl.textContent = VIEWS[id].title;
      textEl.textContent = VIEWS[id].text;
      side.classList.remove('swap');
    }, previous && !reduceMotion() ? 200 : 0);

    if (press && previous) pressKey(id === 'home' ? OPPOSITE[previous] : id);
  }

  /* ------------------------------------------------------------------- the route */

  let step = 0;
  let timer = 0;
  let heldUntil = 0;

  // A visitor's click holds the route still for a while; otherwise it goes round for as long as the page is open.
  function pauseAuto() { heldUntil = Date.now() + PAUSE_AFTER_CLICK_MS; }

  function tick() {
    if (Date.now() >= heldUntil && !reduceMotion()) {
      step = (step + 1) % ROUTE.length;
      goTo(ROUTE[step]);
    }
    timer = setTimeout(tick, STEP_MS);
  }

  goTo('home');
  window.addEventListener('resize', placeFocus);
  new ResizeObserver(placeFocus).observe(map);
  seen.then(() => { timer = setTimeout(tick, STEP_MS); }); // the first step is a full beat after it is first seen
  return { stop() { clearTimeout(timer); } };
}
