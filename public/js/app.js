import { api } from './api.js';
import { h } from './dom.js';
import {
  kcal, plural, startOfDay, toast, untilLabel, whenLabel,
} from './format.js';
import { enterCalendar, initCalendar } from './calendar-view.js';
import { nav } from './nav.js';
import {
  currentItemIndex, initPlateViews, renderItems, renderTotals, resetItems, scrollToTop,
} from './plate-views.js';
import { applySnapshot, sanitizeSnapshot } from './data/backup.js';
import { local } from './data/local.js';
import { openStore } from './data/store.js';
import { applyRememberedLook, applySettings, renderSettings } from './settings-view.js';
import { initSheet } from './sheet.js';
import { initTransfer } from './transfer-view.js';
import { initVoice } from './voice-view.js';
import {
  DEFAULT_SETTINGS, emit, on, plateItems, state,
} from './state.js';

const $ = (selector) => document.querySelector(selector);

applyRememberedLook();

/* -------------------------------------------------------------- auth screen */

function showAuth() {
  $('#app-view').hidden = true;
  $('#auth-view').hidden = false;
  document.title = 'MacroPlate';
}

function setAuthTab(which) {
  const login = which === 'login';
  $('#tab-login').setAttribute('aria-selected', String(login));
  $('#tab-register').setAttribute('aria-selected', String(!login));
  $('#form-login').hidden = !login;
  $('#form-register').hidden = login;
  for (const el of document.querySelectorAll('.form-error')) el.textContent = '';
}
$('#tab-login').addEventListener('click', () => setAuthTab('login'));
$('#tab-register').addEventListener('click', () => setAuthTab('register'));

for (const button of document.querySelectorAll('.pw-toggle')) {
  button.addEventListener('click', () => {
    const input = button.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide' : 'Show';
    button.setAttribute('aria-pressed', String(show));
  });
}

function wireAuthForm(form, action) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    const submit = form.querySelector('button[type="submit"]');
    error.textContent = '';
    submit.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      const { user } = await action(values);
      form.reset();
      // The name typed at sign-up is kept on this device only; the server was never sent it.
      await enterApp(user, { displayName: values.displayName });
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  });
}
wireAuthForm($('#form-login'), (v) => api.login({ email: v.email, password: v.password }));
wireAuthForm($('#form-register'), (v) => api.register({ email: v.email, password: v.password }));

/* ---------------------------------------------------------------- app shell */

/** Reads this device's saved name and settings (nothing here comes from the server). */
async function loadLocalProfile() {
  const profile = await local.profile();
  state.user.displayName = profile.displayName ?? '';
  $('#user-name').textContent = state.user.displayName;
  try {
    state.settings = { ...DEFAULT_SETTINGS, ...(await api.settings()).settings };
  } catch {
    state.settings = { ...DEFAULT_SETTINGS, servings: {} };
  }
}

/**
 * One time only: older versions kept meals, settings and the name on the server. If this account
 * still has any there, copy them to this device, then ask the server to delete its copy.
 */
async function moveOlderServerData() {
  let older;
  try {
    older = await api.legacy();
  } catch {
    return; // offline, or nothing to move: try again next sign-in
  }
  if (!older || older.empty) return;
  const clean = sanitizeSnapshot({
    foods: older.foods, meals: older.meals, settings: older.settings,
    profile: older.displayName ? { displayName: older.displayName } : null,
  });
  await applySnapshot(local.store, clean);
  try {
    await api.deleteLegacy();
    toast('Your meals were moved from the server to this device.');
  } catch { /* the copy here is safe; the server copy is removed next time */ }
}

async function enterApp(user, { displayName = '' } = {}) {
  state.user = { accountId: user.accountId, displayName: '' };
  local.use(await openStore(user.accountId));
  await moveOlderServerData();
  if (displayName && !(await local.profile()).displayName) {
    await local.saveProfile({ displayName: displayName.trim().slice(0, 40) });
  }
  await loadLocalProfile();
  $('#auth-view').hidden = true;
  $('#app-view').hidden = false;
  nav.reset();
  document.title = 'MacroPlate · Your plate';
  applySettings();

  if (!state.scene) {
    try {
      const { createPlateScene } = await import('./plate.js');
      state.scene = createPlateScene($('#plate-canvas'));
    } catch (err) {
      console.error('3D plate failed to load', err);
    }
    if (!state.scene) {
      $('#plate-canvas').append(h('p', { class: 'canvas-fallback', text: "This device can't show the 3D plate, but you can still log, plan and browse your history." }));
    } else {
      applySettings();
      layoutScene();
    }
  }
  await refresh();
  showTips();
}

async function leaveApp() {
  clearTimeout(refreshTimer);
  state.scene?.dispose();
  state.scene = null;
  state.data = null;
  state.user = null;
  await local.store?.close();
  local.use(null);
  $('#plate-canvas').replaceChildren();
  if ($('#sheet').open) $('#sheet').close();
  nav.reset();
  document.documentElement.dataset.theme = 'auto';
  showAuth();
  setAuthTab('login');
  $('#login-email').focus();
}

on('sign-out', async () => {
  try { await api.logout(); } catch { /* the cookie is cleared server-side if reachable; leave either way */ }
  leaveApp();
});

function showTipOnce() {
  try {
    if (localStorage.getItem('mp-tip')) return;
    localStorage.setItem('mp-tip', '1');
  } catch { return; }
  toast('Tip: use the arrow keys, or swipe, to move around.');
}

/** One helpful nudge per sign-in: bring data over (new device), back up (it has been a while), or the arrow-key tip. */
async function showTips() {
  const store = local.store;
  if (!store) return;
  const WEEK = 7 * 86_400_000;
  const counts = await store.counts();
  const empty = counts.foods + counts.meals === 0;
  if (empty && !(await store.getMeta('newDeviceTipShown'))) {
    await store.setMeta('newDeviceTipShown', true);
    toast('New on this device? Settings > Your data > Receive brings your meals over from another one.');
    return;
  }
  const lastBackup = (await store.getMeta('lastBackupAt')) ?? 0;
  const lastNudge = (await store.getMeta('backupNudgeAt')) ?? 0;
  if (!empty && Date.now() - lastBackup > 30 * 86_400_000 && Date.now() - lastNudge > WEEK) {
    await store.setMeta('backupNudgeAt', Date.now());
    toast('Your meals are only on this device. Back them up in Settings > Your data.');
    return;
  }
  showTipOnce();
}

/* Replacing or erasing what this device holds. */

on('data-imported', async () => {
  await loadLocalProfile();
  applySettings();
  renderSettings();
  emit('settings-changed', ['calorieLimit', 'weekStart']);
  emit('mutated');
});

on('data-erase', async () => {
  const accountId = state.user?.accountId;
  if (!accountId) return;
  try {
    await local.store.wipe();
    local.use(await openStore(accountId));
    await loadLocalProfile();
    applySettings();
    renderSettings();
    emit('settings-changed', ['calorieLimit', 'weekStart']);
    emit('mutated');
    toast('Everything on this device was erased.');
  } catch {
    toast('Could not erase the data on this device.', true);
  }
});

// A change made in another tab of this browser shows up here too.
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('macroplate-data') : null;
let fromAnotherTab = false;
on('mutated', () => { if (!fromAnotherTab) channel?.postMessage({ accountId: state.user?.accountId }); });
channel?.addEventListener('message', (event) => {
  if (!state.user || event.data?.accountId !== state.user.accountId) return;
  fromAnotherTab = true;
  emit('mutated');
  fromAnotherTab = false;
});

let refreshTimer = 0;
async function refresh() {
  const now = new Date();
  const start = startOfDay(now).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  try {
    state.data = await api.plate(start, end);
  } catch (err) {
    if (err.status === 401) return leaveApp();
    toast(err.message, true);
    return;
  }
  render();

  // Re-evaluate when the planned meal's time passes or the day rolls over, whichever is first.
  clearTimeout(refreshTimer);
  const next = state.data.next?.scheduledAt ?? Infinity;
  const wait = Math.min(next, end) - Date.now() + 500;
  refreshTimer = setTimeout(refresh, Math.min(Math.max(wait, 1000), 2 ** 31 - 1));
}

on('mutated', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('#app-view').hidden) refresh();
});
setInterval(() => {
  if (state.data?.mode === 'planned' && !$('#app-view').hidden) renderHero();
}, 30_000);

/* -------------------------------------------------------------------- home */

function renderHero() {
  const d = state.data;
  if (!d) return;
  const badge = $('#hero-badge');
  const title = $('#hero-title');
  const sub = $('#hero-sub');
  badge.dataset.mode = d.mode;

  if (d.mode === 'eaten') {
    badge.textContent = 'Eaten today';
    title.textContent = 'Today on your plate';
    const hidden = d.eaten.length > 9 ? ' · showing the latest 9' : '';
    sub.textContent = `${plural(d.eaten.length, 'item')} · ${kcal(d.totals.calories)} so far${hidden}`;
  } else if (d.mode === 'planned') {
    const isToday = new Date(d.next.scheduledAt) < new Date(startOfDay(new Date()).getTime() + 86_400_000);
    badge.textContent = 'Up next';
    title.textContent = d.next.name;
    sub.textContent = `${whenLabel(d.next.scheduledAt)}${isToday ? ` (${untilLabel(d.next.scheduledAt)})` : ''} · nothing eaten yet today`;
  } else {
    badge.textContent = 'Nothing yet';
    title.textContent = 'Your plate is empty';
    sub.textContent = 'Log what you eat, or plan your next meal, with the Add button.';
  }
}

function render() {
  const items = plateItems();
  renderHero();
  state.scene?.setItems(items, { ghost: state.data.mode === 'planned' });
  if (nav.current === 'items') { renderItems(); state.scene?.focusItem(currentItemIndex()); }
  if (nav.current === 'totals') renderTotals();
  $('#plate-canvas').setAttribute('aria-label', items.length
    ? `3D plate showing ${items.map((i) => i.name).join(', ')}`
    : '3D view of an empty plate');
}

on('settings-changed', () => {
  if (state.data) { renderTotals(); renderHero(); }
});

/* ------------------------------------------------------- scene and screens */

/** How much of the screen (px) the panels cover, so the plate is framed in the free area. */
function homeLayout() {
  const caption = $('#home-caption').getBoundingClientRect();
  return { top: caption.bottom > 0 ? caption.bottom + 6 : 130, bottom: 92 };
}

function layoutFor(view) {
  const scene = state.scene;
  if (!scene) return;
  if (view === 'items') {
    const card = $('#view-items');
    card.hidden = false;
    // The bottom 64 px is kept clear for the "back to plate" button.
    scene.setLayout({ top: card.querySelector('[data-slide]').offsetHeight, bottom: 64 });
  } else if (view === 'totals') {
    const card = $('#view-totals');
    card.hidden = false;
    scene.setLayout({ top: 60, bottom: card.querySelector('[data-slide]').offsetHeight });
  } else {
    $('#view-home').hidden = false;
    scene.setLayout(homeLayout());
  }
}

function layoutScene() { layoutFor(nav.current); }

let resizeFrame = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(layoutScene);
});
for (const card of document.querySelectorAll('#view-items [data-slide], #view-totals [data-slide]')) {
  new ResizeObserver(() => { if (!card.closest('[hidden]')) layoutScene(); }).observe(card);
}

nav.init({
  onStart(to, from) {
    const scene = state.scene;
    scene?.setPaused(false);
    if (to === 'settings') renderSettings();
    if (to === 'calendar') enterCalendar();
    if (to === 'items') {
      resetItems(); // always start on the first food (before drawing the card, so card and plate agree)
      renderItems();
      layoutFor('items');
      scene?.setMode('items');
      scrollToTop('items'); // and at the top of its card, however far it was scrolled last time
    } else if (to === 'totals') {
      renderTotals();
      layoutFor('totals');
      scene?.setMode('totals');
      scrollToTop('totals');
    } else if (to === 'home') {
      layoutFor('home');
      scene?.setMode('home');
    }
  },
  onSettled(to) {
    // A full-screen page covers the plate, so stop drawing it until we come back.
    if (to === 'settings' || to === 'calendar') state.scene?.setPaused(true);
    if (to === 'home') layoutScene();
  },
});

initPlateViews();
initSheet();
initVoice();
initTransfer();
initCalendar();

/* --------------------------------------------------------------------- boot */

(async function boot() {
  try {
    const { user } = await api.me();
    await enterApp(user);
  } catch {
    showAuth();
  }
})();
