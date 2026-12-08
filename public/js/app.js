import { api } from './api.js';
import { h } from './dom.js';
import {
  addDays, isTodaysMeal, kcal, plural, startOfDay, toast, untilLabel, whenLabel,
} from './format.js';
import { enterCalendar, initCalendar } from './calendar-view.js';
import { nav } from './nav.js';
import {
  currentItemIndex, initPlateViews, renderItems, renderTotals, resetItems, scrollToTop,
} from './plate-views.js';
import { applySnapshot, sanitizeSnapshot } from './data/backup.js';
import { local } from './data/local.js';
import { openStore } from './data/store.js';
import { applyRememberedLook } from './appearance.js';
import { useLabels } from './foods.js';
import { useMyFoods } from './my-foods.js';
import { applySettings, renderSettings } from './settings-view.js';
import { initSheet } from './sheet.js';
import { initEat } from './eat-view.js';
import { initLabel } from './label-view.js';
import { initTransfer } from './transfer-view.js';
import { lockTouch } from './touch-lock.js';
import { initVoice } from './voice-view.js';
import {
  DEFAULT_SETTINGS, emit, on, plateItems, plateView, state,
} from './state.js';

const $ = (selector) => document.querySelector(selector);

applyRememberedLook();
lockTouch(); // no double-tap zoom, no pull-down-to-reload

/* ---------------------------------------------------------------- app shell */
// Signing in and creating an account are a pop-up on the home page (see landing/auth-dialog.js).
// This page is the signed-in app: without a session it sends you there, and signing out goes back there.

const LOGIN_PAGE = '/#login';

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
  // Numbers copied from nutrition labels replace the built-in ones for those foods.
  try {
    useLabels((await api.labels()).labels);
  } catch {
    useLabels({});
  }
  // The foods this person added themselves ("Custom food") and kept.
  try {
    useMyFoods((await api.customFoods()).foods);
  } catch {
    useMyFoods({});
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

async function enterApp(user) {
  state.user = { accountId: user.accountId, displayName: '' };
  local.use(await openStore(user.accountId));
  await moveOlderServerData();
  await loadLocalProfile();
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
  state.preview = null;
  state.user = null;
  useLabels({});
  useMyFoods({});
  await local.store?.close();
  local.use(null);
  $('#plate-canvas').replaceChildren();
  if ($('#sheet').open) $('#sheet').close();
  nav.reset();
  document.documentElement.dataset.theme = 'auto';
  $('#app-view').hidden = true;
  location.replace(LOGIN_PAGE);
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
  await revalidatePreview();
  render();

  // Re-evaluate when the next planned meal's time comes (it goes from "Up next" to waiting to be confirmed) or the day
  // rolls over, whichever is first. A meal whose time has passed stays on the plate until it is eaten or removed.
  clearTimeout(refreshTimer);
  const next = (state.data.upcoming ?? []).find((meal) => meal.scheduledAt > Date.now())?.scheduledAt ?? Infinity;
  const wait = Math.min(next, end) - Date.now() + 500;
  refreshTimer = setTimeout(refresh, Math.min(Math.max(wait, 1000), 2 ** 31 - 1));
}

on('mutated', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('#app-view').hidden) refresh();
});
setInterval(() => {
  if (plateView().mode === 'planned' && !$('#app-view').hidden) renderHero();
}, 30_000);

/* ------------------------------------------------- a planned meal on the plate */

/** The meal picked in the calendar may have been eaten, changed or removed since: look it up again. */
async function revalidatePreview() {
  const picked = state.preview;
  if (!picked) return;
  try {
    const day = startOfDay(new Date(picked.scheduledAt));
    const { planned } = await api.day(day.getTime(), addDays(day, 1).getTime());
    state.preview = planned.find((meal) => meal.id === picked.id) ?? null;
  } catch { /* keep showing what we have; the next refresh tries again */ }
}

/** Shows a planned meal on the plate, see-through (picked in the calendar), or goes back to today's plate (null). */
function previewMeal(meal) {
  state.preview = meal;
  if (meal) nav.go('home'); // from the calendar: slide back to the plate, which is un-paused as it starts
  render();
  if (meal) $('#nav-status').textContent = `${meal.name} shown on the plate, see-through`;
}
on('preview-meal', previewMeal);
$('#hero-clear').addEventListener('click', () => previewMeal(null));

/* -------------------------------------------------------------------- home */

function renderHero() {
  const d = state.data;
  if (!d) return;
  const view = plateView();
  const badge = $('#hero-badge');
  const title = $('#hero-title');
  const sub = $('#hero-sub');
  badge.dataset.mode = view.mode;
  $('#hero-clear').hidden = !view.previewed;

  if (view.mode === 'eaten') {
    badge.textContent = 'Eaten today';
    title.textContent = 'Today on your plate';
    const hidden = d.eaten.length > 9 ? ' · showing the latest 9' : '';
    sub.textContent = `${plural(d.eaten.length, 'item')} · ${kcal(d.totals.calories)} so far${hidden}`;
  } else if (view.mode === 'planned') {
    const meal = view.meal;
    const today = isTodaysMeal(meal);
    const soon = today && meal.scheduledAt > Date.now();
    const late = today && !soon; // its time has passed and it is not confirmed yet
    const when = `${whenLabel(meal.scheduledAt)}${soon ? ` (${untilLabel(meal.scheduledAt)})` : ''}`;
    badge.textContent = view.previewed ? 'Planned meal' : late ? 'Planned' : 'Up next';
    title.textContent = meal.name;
    const left = plural(meal.items.length, 'food');
    const others = view.meals.length > 1 ? ` · ${plural(view.meals.length - 1, 'other meal')} planned too` : '';
    const eatenNote = view.eatenCount ? `${plural(view.eatenCount, 'food')} eaten today` : 'nothing eaten yet today';
    sub.textContent = view.previewed
      ? `${when} · ${left} left to eat${today ? '. Confirm each one as you eat it (Items or Totals).' : ''}${others}`
      : `${when}${late ? ' · confirm each food as you eat it (Items or Totals)' : ''} · ${eatenNote}${others}`;
  } else {
    badge.textContent = 'Nothing yet';
    title.textContent = 'Your plate is empty';
    sub.textContent = 'Log what you eat, or plan your next meal, with the Add button.';
  }
}

function render() {
  const items = plateItems();
  renderHero();
  state.scene?.setItems(items); // a food that is only planned carries ghost: true and is drawn see-through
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
initEat();
initLabel();
initSheet();
initVoice();
initTransfer();
initCalendar();

/* --------------------------------------------------------------------- boot */

(async function boot() {
  let user;
  try {
    ({ user } = await api.me());
  } catch {
    // No session (or the server is unreachable): the sign-in page is the way in.
    location.replace(LOGIN_PAGE);
    return;
  }
  await enterApp(user);
})();
