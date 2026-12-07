// The home page (/). It starts each demo on its own, so one failing (an old browser, no WebGL) never
// takes the others down, and it shows "Open your plate" instead of Log in / Sign up when you are
// already signed in. No analytics, no third-party requests: everything here comes from this site.

import { api } from './api.js';
import { applyRememberedLook } from './appearance.js';
import { initAuthDialog } from './landing/auth-dialog.js';
import { flatPlate } from './landing/flat-plate.js';
import { itemsFromPhrase } from './landing/demo-meals.js';

const $ = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

applyRememberedLook();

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
  let timer = 0;
  new IntersectionObserver(([entry]) => {
    clearInterval(timer);
    if (!entry.isIntersecting) return;
    scramble(el, final);
    timer = setInterval(() => scramble(el, final), 7000);
  }, { threshold: 0.4 }).observe(flow);
}
initHashDemo();

/* ----------------------------------------------------------- the demos */

function safely(name, load) {
  load().catch((err) => console.warn(`${name} did not start`, err));
}

safely('hero demo', async () => (await import('./landing/hero-demo.js')).initHeroDemo());
safely('tour', async () => (await import('./landing/tour.js')).initTour());
safely('food gallery', async () => (await import('./landing/food-gallery.js')).initFoodGallery());

// The phone's 3D plate is made when the section is about to scroll into view.
const looks = $('#looks');
if (looks) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    safely('look demo', async () => (await import('./landing/look-demo.js')).initLookDemo());
  }, { rootMargin: '500px 0px' });
  observer.observe(looks);
}

// The closing picture is a flat plate, so it costs nothing to draw.
const cta = $('#cta-plate');
if (cta) cta.append(flatPlate(itemsFromPhrase('salmon, sweet potato, broccoli and a glass of milk for dinner').items));
