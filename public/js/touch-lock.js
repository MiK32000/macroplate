// Phone behaviour that makes the app feel like an app rather than a web page.
//
//   - A double tap no longer zooms in. (CSS: `touch-action: manipulation`. Pinching still works.)
//   - Pulling down at the top of the screen no longer reloads the page. (CSS: `overscroll-behavior`, which
//     most browsers honour, plus the guard below for the ones that do not.)
//   - Optional full screen, which hides the browser's address bar where the browser allows it. An app added
//     to the home screen has no address bar at all.

const FULLSCREEN_KEY = 'mp-fullscreen';
const SCROLLS = /(auto|scroll)/;

/** Running as an installed app (home-screen icon): there is no browser bar to hide. */
export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches
  || window.matchMedia('(display-mode: fullscreen)').matches
  || navigator.standalone === true;

/** A phone or tablet: the finger is the main pointer. */
export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

/** Can this page ask the browser for full screen? (Android browsers can; iPhone Safari cannot.) */
export const canFullscreen = () =>
  Boolean(document.documentElement.requestFullscreen) && document.fullscreenEnabled === true && !isInstalled();

export function wantsFullscreen() {
  try { return localStorage.getItem(FULLSCREEN_KEY) === '1'; } catch { return false; }
}

async function enterFullscreen() {
  if (document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { /* needs a tap first, or the browser said no: nothing to do */ }
}

/** Turns the full-screen choice on or off (and remembers it on this device). Call it from a tap. */
export function setFullscreen(on) {
  try {
    if (on) localStorage.setItem(FULLSCREEN_KEY, '1');
    else localStorage.removeItem(FULLSCREEN_KEY);
  } catch { /* not remembered: still works for now */ }
  if (on) enterFullscreen();
  else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

/** Could something under this element scroll further up? Then a downward drag is a scroll, not a pull to reload. */
export function canScrollUp(target) {
  for (let node = target; node instanceof Element && node !== document.documentElement; node = node.parentElement) {
    if (node.scrollTop > 0 && SCROLLS.test(getComputedStyle(node).overflowY)) return true;
  }
  return false;
}

/** Call once, when the app starts. */
export function lockTouch() {
  let startY = 0;
  let target = null;
  document.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1) { startY = event.touches[0].clientY; target = event.target; } else target = null;
  }, { passive: true });
  document.addEventListener('touchend', () => { target = null; }, { passive: true });
  document.addEventListener('touchcancel', () => { target = null; }, { passive: true });
  document.addEventListener('touchmove', (event) => {
    if (!target || event.touches.length !== 1 || !event.cancelable) return;
    if (event.touches[0].clientY <= startY) return; // only a downward drag can pull the page down to reload
    if (canScrollUp(target)) return;               // a list or panel is being scrolled back up: let it
    event.preventDefault();
  }, { passive: false });

  // Full screen needs a tap to start, so it begins with the first one (once per visit).
  if (wantsFullscreen() && canFullscreen()) {
    document.addEventListener('pointerup', enterFullscreen, { once: true });
  }
}
