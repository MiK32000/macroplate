import { dragTo, groupAt, offsetOf, settleTarget, wrap } from './carousel-math.js';
import { h, svg } from './dom.js';
import { colorOfChoice } from './model-choices.js';

// The look picker: a ring of 3D food models you turn left and right, and that loops round (no first or last).
//   touch      drag or swipe sideways. The ring follows the finger, so dragging right brings the one on the
//              left to the front, and a quick flick carries on past several.
//   keyboard   the left arrow brings the one on the left to the front, the right arrow the one on the right.
//   mouse      drag it, or press the arrows at its sides. Tapping a model beside the front one brings it forward.
// The models are drawn by model-ring-3d.js (loaded on demand). Without 3D the picker still works: it shows the
// name and color of each look.
//
// createModelCarousel({ choices, groups, index, onChange, onUser, active, load3d }) returns { el, ... }:
//   onChange(choice, index)  the front look changed (by anything but `silent` moves)
//   onUser()                 the person touched the picker (the home page's demo stops playing by itself)
//   groups                   [{ label, start }] chips that jump to a kind of food; optional
//   load3d                   a promise: the 3D models are made once it settles (default: at once)

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const chevron = (dir) => svg('svg', {
  viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
}, svg('path', { d: dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7' }));

export function createModelCarousel({
  choices, groups = [], index = 0, onChange, onUser, active = true, label = 'Looks for your food', load3d = Promise.resolve(),
}) {
  const n = choices.length;
  let target = wrap(index, n); // the item the ring is turning to (a whole number; it counts past the ends, so the loop has no seam)
  let pos = target;            // where the ring is now: a number between items while it turns
  let drag = null;
  let isActive = active;
  let layer = null;            // the 3D view, once it is ready
  let disposed = false;
  let needsFrame = true;
  let raf = 0;
  let lastTime = 0;
  let lastPos = NaN;

  /* ----------------------------------------------------------------- page parts */

  const nameEl = h('span', { class: 'mc-name' });
  const subEl = h('span', { class: 'mc-sub' });
  const caption = h('p', { class: 'mc-caption', 'aria-live': 'polite', 'aria-atomic': 'true' }, nameEl, subEl);
  const prev = h('button', { class: 'mc-nav mc-prev', type: 'button', 'aria-label': 'Show the look on the left' }, chevron(-1));
  const next = h('button', { class: 'mc-nav mc-next', type: 'button', 'aria-label': 'Show the look on the right' }, chevron(1));
  const flatDot = h('i', { class: 'mc-flat-dot' });
  const flat = h('div', { class: 'mc-flat' }, flatDot); // stands in until the 3D models are drawn, and for good without 3D
  const stage = h('div', {
    class: 'mc-stage', tabindex: '0', role: 'group', 'aria-roledescription': 'carousel', 'aria-label': label, 'aria-keyshortcuts': 'ArrowLeft ArrowRight',
  }, flat, prev, next);

  const chips = groups.map((g) => h('button', {
    type: 'button', class: 'chip mc-chip', 'aria-pressed': 'false', text: g.label,
    onclick: () => { onUser?.(); goTo(g.start); },
  }));
  const chipRow = groups.length ? h('div', { class: 'mc-groups', role: 'group', 'aria-label': 'Jump to a kind of food' }, chips) : null;

  const keyLeft = h('kbd', { class: 'mc-key', text: '←' });
  const keyRight = h('kbd', { class: 'mc-key', text: '→' });
  const hint = h('p', { class: 'mc-hint' }, 'Swipe or drag, or press ', keyLeft, ' ', keyRight);
  const el = h('div', { class: 'mc' }, stage, caption, chipRow, hint);

  /* --------------------------------------------------------------------- state */

  function refresh(i = wrap(target, n)) {
    const choice = choices[i];
    nameEl.textContent = choice.name;
    const group = groups.length ? groupAt(groups, i) : null;
    subEl.textContent = `${group ? `${group.label} · ` : ''}${i + 1} of ${n}`;
    flatDot.style.setProperty('--dot', colorOfChoice(choice));
    chips.forEach((chip, k) => chip.setAttribute('aria-pressed', String(groups[k] === group)));
    if (chipRow && group && chipRow.clientWidth) {
      const chip = chips[groups.indexOf(group)];
      chipRow.scrollTo?.({ left: chip.offsetLeft - (chipRow.clientWidth - chip.offsetWidth) / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }

  function setTarget(t, { instant = false, silent = false } = {}) {
    const before = wrap(target, n);
    target = t;
    if (instant || reduceMotion() || !layer) pos = t;
    needsFrame = true;
    const now = wrap(target, n);
    refresh(now);
    if (now !== before && !silent) onChange?.(choices[now], now);
  }

  /** One look to the left (-1) or right (1). */
  const step = (dir, options) => setTarget(Math.round(target) + dir, options);

  /** Turns to look number `i`, the short way round. */
  function goTo(i, options) {
    const here = Math.round(target);
    setTarget(here + offsetOf(wrap(i, n), here, n), options);
  }

  function flashKey(dir) {
    const key = dir < 0 ? keyLeft : keyRight;
    key.classList.add('pressed');
    setTimeout(() => key.classList.remove('pressed'), 220);
  }

  const pxPerItem = () => (layer ? layer.perItem() : Math.max(80, stage.clientWidth * 0.3));

  /* ------------------------------------------------------------------ the loop */

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min((now - lastTime) / 1000 || 0.016, 0.1);
    lastTime = now;
    if (!drag) {
      const diff = target - pos;
      pos = Math.abs(diff) < 0.0008 ? target : pos + diff * (1 - Math.exp(-dt * 9));
    }
    const spin = !reduceMotion();
    // With reduced motion nothing moves by itself, so a frame is only drawn when something changed.
    if (!spin && !needsFrame && pos === lastPos) return;
    lastPos = pos;
    needsFrame = layer.frame(pos, dt, spin);
  }

  function sync() {
    const want = isActive && layer && !disposed;
    if (want && !raf) { lastTime = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!want && raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* -------------------------------------------------------------- the person's turn */

  function handleKey(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return false;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName ?? '')) return false;
    let dir = 0;
    if (event.key === 'ArrowLeft') dir = -1;
    else if (event.key === 'ArrowRight') dir = 1;
    else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      onUser?.();
      goTo(event.key === 'Home' ? 0 : n - 1);
      return true;
    } else return false;
    event.preventDefault();
    onUser?.();
    flashKey(dir);
    step(dir);
    return true;
  }
  el.addEventListener('keydown', handleKey);

  prev.addEventListener('click', () => { onUser?.(); step(-1); });
  next.addEventListener('click', () => { onUser?.(); step(1); });

  stage.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.mc-nav') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    onUser?.();
    drag = { id: event.pointerId, x0: event.clientX, pos0: pos, moved: false, samples: [[event.timeStamp, event.clientX]] };
    try { stage.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
  });

  stage.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < 6) return;
    drag.moved = true;
    stage.classList.add('dragging');
    pos = dragTo(drag.pos0, dx, pxPerItem());
    needsFrame = true;
    refresh(wrap(pos, n));
    drag.samples.push([event.timeStamp, event.clientX]);
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0][0] > 120) drag.samples.shift();
  });

  function release(event, cancelled) {
    if (!drag || event.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    stage.classList.remove('dragging');
    try { stage.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (!d.moved) {
      // A tap on a model beside the front one brings it to the front.
      const hit = !cancelled && layer ? layer.pick(event.clientX, event.clientY) : null;
      if (hit !== null && hit !== wrap(target, n)) goTo(hit);
      return;
    }
    const first = d.samples[0];
    const last = d.samples.at(-1);
    const ms = last[0] - first[0];
    const velocity = ms > 20 ? ((-(last[1] - first[1]) / ms) * 1000) / pxPerItem() : 0; // items a second
    setTarget(cancelled ? Math.round(pos) : settleTarget(pos, velocity));
  }
  stage.addEventListener('pointerup', (event) => release(event, false));
  stage.addEventListener('pointercancel', (event) => release(event, true));

  /* ---------------------------------------------------------------------- 3D */

  const observer = new ResizeObserver(() => { if (layer?.resize()) needsFrame = true; });
  observer.observe(stage);

  const ready = (async () => {
    try {
      await load3d; // the home page makes its 3D pieces one at a time
      const { createRingView } = await import('./model-ring-3d.js');
      if (disposed) return false;
      const view = await createRingView({ stage, choices });
      if (disposed) { view.dispose(); return false; }
      layer = view;
      view.resize();
      view.setAccent(getComputedStyle(stage).getPropertyValue('--accent').trim());
      pos = target;
      flat.hidden = true;
      el.classList.add('has-3d');
      needsFrame = true;
      sync();
      return true;
    } catch (err) {
      console.warn('The 3D look picker is unavailable on this device', err);
      el.classList.add('no-3d');
      return false;
    }
  })();

  refresh();

  return {
    el,
    ready,
    /** The look at the front, and its number. */
    get choice() { return choices[wrap(target, n)]; },
    get index() { return wrap(target, n); },
    step,
    goTo,
    flashKey,
    handleKey,
    focus() { stage.focus({ preventScroll: true }); },
    /** Draw only while the picker is on screen (the home page's demo, the open pop-up). */
    setActive(value) {
      isActive = value;
      needsFrame = true;
      if (value && layer) layer.setAccent(getComputedStyle(stage).getPropertyValue('--accent').trim());
      sync();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      observer.disconnect();
      layer?.dispose();
      layer = null;
    },
  };
}
