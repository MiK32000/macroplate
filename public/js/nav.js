import { state } from './state.js';

// Moves between the five screens without leaving the page:
//
//                 ^ items
//   < settings    home    calendar >
//                 v totals
//
// Arrow keys (or swipes) go out from home in that direction; the opposite arrow comes back.
// Inside items, left/right step through the foods; inside the calendar, up/down step through
// time. Screens register those extra moves with nav.register().

const $ = (selector) => document.querySelector(selector);

const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

/** Where each arrow leads from each screen. */
const MAP = {
  home: { left: 'settings', right: 'calendar', up: 'items', down: 'totals' },
  settings: { right: 'home' },
  calendar: { left: 'home' },
  items: { down: 'home' },
  totals: { up: 'home' },
};

/** Which side of home each screen lives on: [x, y] with -1 = left/up, +1 = right/down. */
const SIDE = { settings: [-1, 0], calendar: [1, 0], items: [0, -1], totals: [0, 1] };
const PAGES = new Set(['settings', 'calendar']); // full-screen pages that slide over home
const NAMES = { home: 'Home', settings: 'Settings', calendar: 'Calendar', items: 'Item macros', totals: 'Plate totals' };

const DURATION = 380;
const SLACK = 800; // how long after a slide should have ended we stop waiting for the browser to say so
const EASING = 'cubic-bezier(0.22, 0.8, 0.24, 1)';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// A slide is never cut short: while one plays, the next key press or swipe is remembered
// (only the latest) and runs as soon as the screen has landed. Interrupting a slide midway
// is what used to leave screens stuck off to one side or invisible.
let current = 'home'; // where the screen is going to be once the slide in progress has landed
let hooks = {};
const handlers = {};
let slideInProgress = null; // { land() } while a slide plays
let queued = null;          // the latest move asked for during a slide
let ignorePops = 0;         // popstate events caused by our own history.back()

const el = (view) => $(`#view-${view}`);
const base = () => $('#base');
const appVisible = () => !$('#app-view').hidden;
const slider = (view) => el(view).querySelector('[data-slide]') || el(view);

function isEditable(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'));
}

/** True if a touch that began on `target` could be an ordinary scroll along `axis`. */
function inScrollable(target, axis) {
  for (let node = target; node instanceof Element && node.id !== 'app-view'; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (axis === 'y' && /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return true;
    if (axis === 'x' && /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1) return true;
  }
  return false;
}

/**
 * Plays several animations together and, once they have all ended (or the browser failed to
 * tell us), removes them, runs `onDone` to hide whatever is now off screen, and then runs the
 * move that was queued meanwhile. Every animation is removed exactly once.
 */
function slide(parts, onDone) {
  const anims = parts.map(([node, frames]) => node.animate(frames, { duration: DURATION, easing: EASING, fill: 'both' }));
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    clearTimeout(timer);
    for (const anim of anims) anim.cancel();
    slideInProgress = null;
    onDone?.();
    const next = queued;
    queued = null;
    next?.();
  };
  const timer = setTimeout(land, DURATION + SLACK);
  Promise.all(anims.map((anim) => anim.finished)).then(land, () => {});
  slideInProgress = { land };
}

/** Run `move` now, or right after the slide in progress has landed. */
function whenLanded(move) {
  if (!slideInProgress) return move();
  queued = move;
  return true;
}

/** Land the slide in progress immediately and forget any queued move (programmatic moves, Back button). */
function landNow() {
  queued = null;
  slideInProgress?.land();
}

function setShown(view, shown) {
  el(view).hidden = !shown;
}

/** The screen as it should look once the move to `view` has finished. Safe to call at any time. */
function applyFinalState(view) {
  const page = PAGES.has(view);
  for (const spoke of Object.keys(SIDE)) setShown(spoke, spoke === view);
  setShown('home', view === 'home' || page); // under a full-screen page, home is hidden along with #base
  base().hidden = page;
}

function announce(text) {
  const live = $('#nav-status');
  if (live) live.textContent = text;
}

/* -------------------------------------------------------------- transitions */

function transition(from, to, instant) {
  const quick = instant || reduceMotion.matches;
  const leaving = to === 'home';
  const spoke = leaving ? from : to;

  // Spoke to spoke can only happen through browser history; skip the animation.
  if (from !== 'home' && to !== 'home') {
    applyFinalState(to);
    return;
  }

  const [dx, dy] = SIDE[spoke];
  const isPage = PAGES.has(spoke);

  if (!leaving) {
    // home -> spoke
    setShown(spoke, true);
    if (isPage) {
      const done = () => { base().hidden = true; hooks.onSettled?.(to, from); };
      if (quick) return done();
      slide([
        [el(spoke), [{ transform: `translate(${dx * 100}%, 0)` }, { transform: 'translate(0, 0)' }]],
        [base(), [{ transform: 'translate(0, 0)', opacity: 1 }, { transform: `translate(${-dx * 22}%, 0)`, opacity: 0.55 }]],
      ], done);
    } else {
      const done = () => { setShown('home', false); hooks.onSettled?.(to, from); };
      if (quick) return done();
      slide([
        [slider(spoke), [{ transform: `translate(0, ${dy * 100}%)` }, { transform: 'translate(0, 0)' }]],
        [el('home'), [{ opacity: 1 }, { opacity: 0 }]],
      ], done);
    }
  } else {
    // spoke -> home
    setShown('home', true);
    if (isPage) {
      base().hidden = false;
      const done = () => { setShown(spoke, false); hooks.onSettled?.(to, from); };
      if (quick) return done();
      slide([
        [el(spoke), [{ transform: 'translate(0, 0)' }, { transform: `translate(${dx * 100}%, 0)` }]],
        [base(), [{ transform: `translate(${-dx * 22}%, 0)`, opacity: 0.55 }, { transform: 'translate(0, 0)', opacity: 1 }]],
      ], done);
    } else {
      const done = () => { setShown(spoke, false); hooks.onSettled?.(to, from); };
      if (quick) return done();
      slide([
        [slider(spoke), [{ transform: 'translate(0, 0)' }, { transform: `translate(0, ${dy * 100}%)` }]],
        [el('home'), [{ opacity: 0 }, { opacity: 1 }]],
      ], done);
    }
  }
}

/**
 * Switch screens. `instant` skips the slide; `fromPop` means the browser's Back button caused it.
 * Called from outside the input handlers (or by Back), it lands any slide in progress first.
 */
function go(to, { instant = false, fromPop = false } = {}) {
  if (to === current || !el(to)) return false;
  landNow();
  const from = current;
  applyFinalState(from);
  current = to;

  if (!fromPop) {
    if (to !== 'home') history.pushState({ view: to }, '');
    else if (history.state?.view) { ignorePops += 1; history.back(); }
  }

  hooks.onStart?.(to, from);
  transition(from, to, instant);
  announce(NAMES[to]);
  requestAnimationFrame(() => el(to).querySelector('[data-focus]')?.focus({ preventScroll: true }));
  return true;
}

/* -------------------------------------------------------------------- input */

/** Applies an arrow (from a key or a swipe). Returns true if something happened (or will, once the slide lands). */
function arrow(dir, source = 'key') {
  return whenLanded(() => {
    if (handlers[current]?.onArrow?.(dir, source) === true) return true;
    const to = MAP[current]?.[dir];
    return to ? go(to) : false;
  });
}

function onKeyDown(event) {
  if (!appVisible() || event.defaultPrevented) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if ($('dialog[open]')) return;

  if (event.key === 'Escape') {
    if (isEditable(event.target)) { event.target.blur(); event.preventDefault(); return; }
    if (current !== 'home') { whenLanded(() => go('home')); event.preventDefault(); }
    return;
  }
  const dir = ARROWS[event.key];
  if (dir && !isEditable(event.target) && arrow(dir)) event.preventDefault();
}

let touch = null;

function onTouchStart(event) {
  if (!appVisible() || $('dialog[open]')) { touch = null; return; }
  if (event.touches.length > 1) { touch = { multi: true }; return; }
  const t = event.touches[0];
  touch = { x: t.clientX, y: t.clientY, time: performance.now(), target: event.target, multi: false };
}

function onTouchEnd(event) {
  const start = touch;
  if (event.touches.length > 0) return; // other fingers still down
  touch = null;
  if (!start || start.multi) return;
  const t = event.changedTouches[0];
  const dx = t.clientX - start.x;
  const dy = t.clientY - start.y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const horizontal = ax > ay;
  const distance = horizontal ? ax : ay;
  if (distance < 56 || distance < 1.4 * (horizontal ? ay : ax)) return;
  if (isEditable(start.target) || start.target.closest?.('[data-noswipe]')) return;
  if (inScrollable(start.target, horizontal ? 'x' : 'y')) return;

  // On the plate itself a slow drag turns the plate; only a quick flick changes screen.
  if (current === 'home' && start.target.closest?.('#plate-canvas')) {
    const elapsed = performance.now() - start.time;
    if (elapsed > 320 || distance / Math.max(elapsed, 1) < 0.45) return;
  }

  let dir = horizontal ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
  // 'drag' (the default) moves the page like a map: swiping left pulls the calendar in from the
  // right, swiping up pulls the plate totals up from below. 'keys' swipes the way the arrow points.
  if (state.settings.swipeMode !== 'keys') dir = OPPOSITE[dir];
  arrow(dir, 'swipe');
}

function onPopState(event) {
  if (ignorePops > 0) { ignorePops -= 1; return; } // our own history.back(): the screen is already moving
  go(event.state?.view ?? 'home', { fromPop: true });
}

/* --------------------------------------------------------------------- API */

export const nav = {
  get current() { return current; },

  /** Wire up input. hooks: onStart(to, from) when a move begins, onSettled(to, from) when it ends. */
  init(h) {
    hooks = h;
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('touchcancel', () => { touch = null; }, { passive: true });
    window.addEventListener('popstate', onPopState);
    // Buttons around the home screen and "back" buttons on the other screens.
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('[data-go]');
      if (button) whenLanded(() => go(button.dataset.go));
    });
  },

  /** Screens add their own arrow behaviour: onArrow(dir, source) returns true when it used the arrow. */
  register(view, h) { handlers[view] = h; },

  go,
  arrow,

  /** Back to home with no animation (sign-out, session expiry). */
  reset() {
    landNow();
    applyFinalState('home');
    current = 'home';
    if (history.state?.view) history.replaceState(null, '');
  },
};
