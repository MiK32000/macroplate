// The Log in / Sign up pop-up on the home page. Anything marked data-auth="login" or "register" opens it;
// /#login and /#signup open it too (the app sends signed-out visitors to /#login), and the browser's
// Back button closes it. It talks to the server only to sign in or create the account: the name typed
// at sign-up is saved in this device's own storage and never sent anywhere.
//
// Its third tab, "QR code", shows a code that opens this home page (so a phone can scan it from a
// computer's screen) with the address written out underneath. The code is drawn here, on the device.

import { api } from '../api.js';
import { local } from '../data/local.js';
import { openStore } from '../data/store.js';

const APP_PAGE = '/app/';
const HASH = { login: '#login', register: '#signup', qr: '#qr' };
const WHICH = { '#login': 'login', '#signup': 'register', '#qr': 'qr' };
const TEXT = {
  login: { title: 'Welcome back', tagline: 'Log in to see your plate.' },
  register: { title: 'Create your account', tagline: 'It takes under a minute. Your meals stay on your device.' },
  qr: { title: 'Open it on your phone', tagline: 'Point your phone’s camera at the code, or type the address.' },
};
const FINE_ACCOUNT = 'Online, only your email and password are kept, and both are encrypted. Your meals, plans and name stay on your own device.';
const FINE_QR = 'The code holds only this page’s address. Nothing about you is in it.';
const CLOSE_MS = 260;
const SVG_NS = 'http://www.w3.org/2000/svg';

const $ = (selector, root = document) => root.querySelector(selector);

/** The home page's address, with https:// (or http:// when you are running it on your own computer). */
export const homeLink = () => `${location.origin}/`;

/** Draws the QR code for `link` into `box` as an SVG: black squares on white, as scanners expect. */
async function drawQr(box, link) {
  const { qrMatrix, qrPath, QUIET_ZONE } = await import('./qr-code.js');
  const qr = qrMatrix(link);
  const side = qr.size + QUIET_ZONE * 2;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${side} ${side}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `QR code that opens ${link}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const paper = document.createElementNS(SVG_NS, 'rect');
  paper.setAttribute('width', String(side));
  paper.setAttribute('height', String(side));
  paper.setAttribute('fill', '#ffffff');
  const ink = document.createElementNS(SVG_NS, 'path');
  ink.setAttribute('d', qrPath(qr));
  ink.setAttribute('fill', '#000000');
  svg.append(paper, ink);
  box.replaceChildren(svg);
}

/** Saves the typed name on this device (the server is never sent it). */
async function saveNameOnDevice(accountId, displayName) {
  const name = String(displayName ?? '').trim().slice(0, 40);
  if (!name) return;
  const store = await openStore(accountId);
  try {
    local.use(store);
    if (!(await local.profile()).displayName) await local.saveProfile({ displayName: name });
  } finally {
    local.use(null);
    await store.close();
  }
}

export function initAuthDialog() {
  const dialog = $('#auth-dialog');
  if (!dialog) return { open() {}, close() {}, setSignedIn() {} };
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let which = 'login';
  let closeTimer = 0;
  let signedIn = false;

  /* ------------------------------------------------------------ tabs */

  let qrDrawn = false;

  /** The code is made the first time its tab is shown, not when the page loads. */
  function showQr() {
    $('#qr-link').textContent = homeLink();
    if (qrDrawn) return;
    qrDrawn = true;
    drawQr($('#qr-box'), homeLink()).catch((err) => {
      qrDrawn = false;
      $('#qr-box').textContent = 'The code could not be drawn here. Use the address below.';
      console.warn('QR code did not draw', err);
    });
  }

  function setTab(next) {
    which = next;
    for (const [name, tab, panel] of [['login', '#tab-login', '#form-login'], ['register', '#tab-register', '#form-register'], ['qr', '#tab-qr', '#panel-qr']]) {
      $(tab).setAttribute('aria-selected', String(name === next));
      $(panel).hidden = name !== next;
    }
    $('#auth-title').textContent = TEXT[next].title;
    $('#auth-tagline').textContent = TEXT[next].tagline;
    $('#auth-fine').textContent = next === 'qr' ? FINE_QR : FINE_ACCOUNT;
    for (const el of dialog.querySelectorAll('.form-error')) el.textContent = '';
    if (next === 'qr') showQr();
  }

  function focusFirstField() {
    if (which === 'qr') return; // nothing to type: leave focus where it is (on the tab, if it was clicked)
    (which === 'login' ? $('#login-email') : $('#register-name'))?.focus({ preventScroll: true });
  }

  /* --------------------------------------------------------- open / close */

  /** `push`: a click added a history entry, so Back closes the pop-up. */
  function open(next, { push = false } = {}) {
    if (signedIn && next !== 'qr') { // already logged in: /#login just means "take me to my plate"
      location.assign(APP_PAGE);
      return;
    }
    clearTimeout(closeTimer);
    dialog.classList.remove('closing');
    setTab(next);
    if (!dialog.open) dialog.showModal();
    const url = `${location.pathname}${location.search}${HASH[next]}`;
    if (push && !history.state?.auth) history.pushState({ auth: true }, '', url);
    else history.replaceState(history.state, '', url);
    // After the pop-up has started to appear, so the keyboard does not jump the page on phones.
    setTimeout(focusFirstField, reduceMotion() ? 0 : 120);
  }

  function hide() {
    if (!dialog.open || dialog.classList.contains('closing')) return;
    if (reduceMotion()) { dialog.close(); return; }
    dialog.classList.add('closing');
    closeTimer = setTimeout(() => { dialog.close(); dialog.classList.remove('closing'); }, CLOSE_MS);
  }

  /** Closes the pop-up and takes /#login or /#signup out of the address bar. */
  function close() {
    if (!dialog.open || dialog.classList.contains('closing')) return;
    hide();
    // (The hash is cleared below, so the address bar is plain "/" again.)
    if (history.state?.auth) history.back(); // the popstate handler finds it already closing
    else if (WHICH[location.hash]) history.replaceState(null, '', location.pathname + location.search);
  }

  function syncFromHash() {
    const target = WHICH[location.hash];
    if (target) open(target);
    else hide();
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-auth]');
    if (!trigger || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    open(trigger.dataset.auth, { push: true });
  });
  $('.auth-close', dialog).addEventListener('click', close);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }); // the dimmed area
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });     // the Esc key
  window.addEventListener('popstate', syncFromHash);

  $('#tab-login').addEventListener('click', () => open('login'));
  $('#tab-register').addEventListener('click', () => open('register'));
  $('#tab-qr').addEventListener('click', () => open('qr'));

  for (const button of dialog.querySelectorAll('.pw-toggle')) {
    button.addEventListener('click', () => {
      const input = button.parentElement.querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Hide' : 'Show';
      button.setAttribute('aria-pressed', String(show));
    });
  }

  /* -------------------------------------------------------------- forms */

  function wireForm(form, action) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const error = $('.form-error', form);
      const submit = $('button[type="submit"]', form);
      const label = submit.textContent;
      error.textContent = '';
      submit.disabled = true;
      try {
        const values = Object.fromEntries(new FormData(form));
        const { user } = await action(values);
        submit.textContent = 'Opening your plate…';
        await saveNameOnDevice(user.accountId, values.displayName).catch(() => {}); // the app asks again if this fails
        form.reset();
        location.assign(APP_PAGE);
      } catch (err) {
        error.textContent = err.message;
        submit.disabled = false;
        submit.textContent = label;
      }
    });
  }
  wireForm($('#form-login'), (v) => api.login({ email: v.email, password: v.password }));
  wireForm($('#form-register'), (v) => api.register({ email: v.email, password: v.password }));

  syncFromHash();
  return {
    open,
    close,
    /** Called once the server says there is a session: the pop-up has nothing left to do. */
    setSignedIn() {
      signedIn = true;
      if (WHICH[location.hash] === 'qr') return; // the code is not about an account: leave it up
      if (WHICH[location.hash]) location.replace(APP_PAGE); // opened by /#login: they meant "take me to my plate"
      else close();
    },
  };
}
