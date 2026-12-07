// The Log in / Sign up pop-up on the home page. Anything marked data-auth="login" or "register" opens it;
// /#login and /#signup open it too (the app sends signed-out visitors to /#login), and the browser's
// Back button closes it. It talks to the server only to sign in or create the account: the name typed
// at sign-up is saved in this device's own storage and never sent anywhere.

import { api } from '../api.js';
import { local } from '../data/local.js';
import { openStore } from '../data/store.js';

const APP_PAGE = '/app/';
const HASH = { login: '#login', register: '#signup' };
const WHICH = { '#login': 'login', '#signup': 'register' };
const TEXT = {
  login: { title: 'Welcome back', tagline: 'Log in to see your plate.' },
  register: { title: 'Create your account', tagline: 'It takes under a minute. Your meals stay on your device.' },
};
const CLOSE_MS = 260;

const $ = (selector, root = document) => root.querySelector(selector);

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

  function setTab(next) {
    which = next;
    const login = next === 'login';
    $('#tab-login').setAttribute('aria-selected', String(login));
    $('#tab-register').setAttribute('aria-selected', String(!login));
    $('#form-login').hidden = !login;
    $('#form-register').hidden = login;
    $('#auth-title').textContent = TEXT[next].title;
    $('#auth-tagline').textContent = TEXT[next].tagline;
    for (const el of dialog.querySelectorAll('.form-error')) el.textContent = '';
  }

  function focusFirstField() {
    (which === 'login' ? $('#login-email') : $('#register-name'))?.focus({ preventScroll: true });
  }

  /* --------------------------------------------------------- open / close */

  /** `push`: a click added a history entry, so Back closes the pop-up. */
  function open(next, { push = false } = {}) {
    if (signedIn) { // already logged in: /#login just means "take me to my plate"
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
      if (WHICH[location.hash]) location.replace(APP_PAGE); // opened by /#login: they meant "take me to my plate"
      else close();
    },
  };
}
