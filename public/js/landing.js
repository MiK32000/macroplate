// The home page (/). Every demo is made as soon as the page loads (one piece at a time, so nothing stalls),
// waits for the first time it is looked at, begins from its first frame, and from then on keeps running
// whether or not it is in view, so scrolling around never finds an animation restarting or jumping.
// Each demo starts on its own, so one failing (an old browser, no WebGL) never takes the others down.
// The page shows "Open your plate" instead of Log in / Sign up when you are already signed in.
// No analytics, no third-party requests: everything here comes from this site.

import { api } from './api.js';
import { applyRememberedLook } from './appearance.js';
import { initAuthDialog } from './landing/auth-dialog.js';
import { firstView, startSectionsOnView } from './landing/first-view.js';
import { flatPlate } from './landing/flat-plate.js';
import { initFoodGallery } from './landing/food-gallery.js';
import { itemsFromPhrase } from './landing/demo-meals.js';
import { restorePageLook } from './landing/page-look.js';

const $ = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

applyRememberedLook();
restorePageLook(); // a look picked earlier in this tab (in "make it yours") covers the page

const auth = initAuthDialog();

/* ----------------------------------------------------- signed in or not */

function showSignedIn() {
  for (const el of all('[data-signed-out]')) el.hidden = true;
  for (const el of all('[data-signed-in]')) el.hidden = false;
  auth.setSignedIn();
}

api.me().then(() => {
  showSignedIn();
  // An installed app opens straight onto the plate, not the home page.
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (installed && !location.hash) location.replace('/app/');
}, () => { /* not signed in (or offline): the Log in and Sign up buttons stay */ });

/* ------------------------------------------------------- scroll reveal */

function initReveal() {
  const items = all('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    document.documentElement.classList.add('no-reveal');
    return;
  }
  // Cards in a row appear one after another.
  for (const group of all('.feature-grid')) {
    [...group.children].forEach((child, i) => child.style.setProperty('--d', String(i % 4)));
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  for (const el of items) observer.observe(el);
}
initReveal();

/* ------------------------------------------- the hash that "scrambles" */

const HEX = '0123456789abcdef';

/** Types random characters that settle, left to right, into `final`. */
function scramble(el, final, ms = 1100) {
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / ms);
    const settled = Math.floor(k * final.length);
    el.textContent = final.slice(0, settled) + Array.from({ length: final.length - settled }, () => HEX[Math.floor(Math.random() * 16)]).join('');
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = final;
  };
  requestAnimationFrame(step);
}

function initHashDemo() {
  const el = $('#hash-email');
  const flow = $('#flow');
  if (!el || !flow || reduceMotion) return;
  const final = el.textContent;
  firstView(flow, { threshold: 0.25 }).then(() => {
    scramble(el, final);
    setInterval(() => scramble(el, final), 7000);
  });
}
initHashDemo();

/* ----------------------------------------------------------- the demos */

// CSS animations (the scrolling foods, the privacy picture, the closing plate) wait on their first frame
// until their section is first looked at, then run for good.
startSectionsOnView();

// The strip of foods takes its place in the page at once; its 3D pictures are drawn below, in turn.
const gallery = initFoodGallery();

const seen = {
  hero: firstView($('#demo'), { threshold: 0.2 }),
  tour: firstView($('#tour-map'), { threshold: 0.3 }),
  looks: firstView($('#look-phone'), { threshold: 0.3 }),
  labels: firstView($('#label-demo'), { threshold: 0.25 }),
  models: firstView($('#model-demo'), { threshold: 0.25 }),
};

function safely(name, load) {
  return load().catch((err) => console.warn(`${name} did not start`, err));
}

/** A short pause for the browser to draw some frames, then a quiet moment: heavy pieces go one at a time. */
const settle = () => new Promise((resolve) => {
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 800 }) : resolve()), 250);
});
const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadDemos() {
  // The tour and the look controls are plain page parts: built at once, so every section has its full size
  // from the start and nothing moves later. The 3D pieces (hero plate, phone plate, food pictures) are made
  // one after another, so none of them hitches another, or the page, while it is being made. The hero's
  // self-playing day waits for the two plates (up to 3 seconds), so their set-up never lands mid-sentence.
  let platesBuilt;
  const heroMayStart = Promise.race([new Promise((resolve) => { platesBuilt = resolve; }), after(3000)]);

  safely('tour', async () => (await import('./landing/tour.js')).initTour({ seen: seen.tour }));
  // The label demo is plain page parts too (no 3D), so it is set up at once and plays when first looked at.
  safely('label demo', async () => (await import('./landing/label-demo.js')).initLabelDemo({ seen: seen.labels }));
  // The look-picker demo has two 3D pieces (the ring, a plate). They are made last, after the food pictures.
  let picturesDrawn;
  const modelsMayDraw = new Promise((resolve) => { picturesDrawn = resolve; });
  safely('look picker demo', async () => (await import('./landing/model-demo.js'))
    .initModelDemo({ seen: seen.models, load3d: modelsMayDraw.then(settle) }));
  const hero = safely('hero demo', async () => (await import('./landing/hero-demo.js'))
    .initHeroDemo({ seen: seen.hero, mayStart: heroMayStart }));
  const looks = safely('look demo', async () => (await import('./landing/look-demo.js'))
    .initLookDemo({ seen: seen.looks, load3d: hero.then(settle) }));
  await hero;
  await looks;
  platesBuilt();
  await settle();
  await gallery.loadPictures(); // one picture per frame: small slices of work, not one long one
  picturesDrawn();
}
loadDemos();

// The closing picture is a flat plate, so it costs nothing to draw.
const cta = $('#cta-plate');
if (cta) cta.append(flatPlate(itemsFromPhrase('salmon, sweet potato, broccoli and a glass of milk for dinner').items));
