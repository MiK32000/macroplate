import { api } from './api.js';
import { clear, h } from './dom.js';
import {
  addDays, amountLabel, colorOf, dayKey, kcal, num, plural, sameDay, startOfDay, timeLabel, toast,
} from './format.js';
import { nav } from './nav.js';
import { ring } from './ring.js';
import { emit, on, state } from './state.js';

// History, plans and calorie rings. Month by default; zoom in for a week, out for the year.

const $ = (selector) => document.querySelector(selector);
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const LEVELS = ['year', 'month', 'week'];
const MONTH_YEAR = new Intl.DateTimeFormat([], { month: 'long', year: 'numeric' });
const SHORT = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric' });
const LONG = new Intl.DateTimeFormat([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const WEEKDAY = new Intl.DateTimeFormat([], { weekday: 'short' });

const cal = {
  zoom: 'month',
  anchor: startOfDay(new Date()),   // a date inside the month / week / year being shown
  selected: startOfDay(new Date()), // the day shown in the detail panel
  days: new Map(),                  // 'YYYY-MM-DD' -> totals (only days with something recorded)
  loaded: new Set(),                // 'YYYY-MM' months already fetched
  detail: null,                     // /api/day for the selected day
  token: 0,
  detailToken: 0,
  opened: false,
};

/* ------------------------------------------------------------------- dates */

const weekStartOf = (d) => addDays(d, -((d.getDay() - state.settings.weekStart + 7) % 7));
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function period() {
  const a = cal.anchor;
  if (cal.zoom === 'year') return { start: new Date(a.getFullYear(), 0, 1), end: new Date(a.getFullYear() + 1, 0, 1) };
  if (cal.zoom === 'month') return { start: new Date(a.getFullYear(), a.getMonth(), 1), end: new Date(a.getFullYear(), a.getMonth() + 1, 1) };
  const start = weekStartOf(a);
  return { start, end: addDays(start, 7) };
}

const inPeriod = (d) => { const { start, end } = period(); return d >= start && d < end; };

function title() {
  const { start, end } = period();
  if (cal.zoom === 'year') return String(start.getFullYear());
  if (cal.zoom === 'month') return MONTH_YEAR.format(start);
  const last = addDays(end, -1);
  return `${SHORT.format(start)} – ${SHORT.format(last)}, ${last.getFullYear()}`;
}

/** Every month touched by the period, whole: data is fetched and cached per month. */
function monthsOf({ start, end }) {
  const out = [];
  const last = addDays(end, -1);
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(d);
  return out;
}

/* ------------------------------------------------------------------- data */

function invalidate() {
  cal.days.clear();
  cal.loaded.clear();
  cal.detail = null;
  if (cal.opened) show();
}

async function loadMonths() {
  const months = monthsOf(period());
  if (months.every((m) => cal.loaded.has(monthKey(m)))) return;
  const token = ++cal.token;
  const grid = $('#cal-grid');
  grid.classList.add('loading');
  try {
    const start = months[0];
    const end = new Date(months.at(-1).getFullYear(), months.at(-1).getMonth() + 1, 1);
    const { days } = await api.calendar(start.getTime(), end.getTime(), TZ);
    if (token !== cal.token) return;
    for (const [key, value] of Object.entries(days)) cal.days.set(key, value);
    months.forEach((m) => cal.loaded.add(monthKey(m)));
  } catch (err) {
    if (token === cal.token) toast(err.message, true);
  } finally {
    if (token === cal.token) grid.classList.remove('loading');
  }
}

async function loadDetail() {
  const token = ++cal.detailToken;
  const start = startOfDay(cal.selected);
  try {
    const detail = await api.day(start.getTime(), addDays(start, 1).getTime());
    if (token !== cal.detailToken) return;
    cal.detail = { key: dayKey(start), ...detail };
  } catch (err) {
    if (token === cal.detailToken) toast(err.message, true);
    return;
  }
  renderDetail();
}

/* ------------------------------------------------------------------ render */

const limit = () => state.settings.calorieLimit;

function level(day) {
  if (!day || !day.count) return 0;
  const f = day.calories / limit();
  if (f > 1) return 4;
  if (f >= 0.85) return 3;
  return f >= 0.5 ? 2 : 1;
}

function dayLabel(date, day) {
  const base = LONG.format(date);
  const eaten = day?.count
    ? `${num(day.calories)} of ${num(limit())} calories`
    : 'nothing recorded';
  const planned = day?.planned ? `, ${plural(day.planned, 'meal')} planned` : '';
  return `${base}: ${eaten}${planned}`;
}

function dayButton(date, size, stroke) {
  const day = cal.days.get(dayKey(date));
  const button = h('button', {
    type: 'button', class: 'day', 'aria-label': dayLabel(date, day),
    'aria-pressed': String(sameDay(date, cal.selected)),
    'data-key': dayKey(date),
  },
  h('span', { class: 'day-ring', style: { '--size': `${size}px` } },
    ring({ value: day?.calories ?? 0, limit: limit(), size, stroke, decorative: true }),
    h('span', { class: 'day-num', text: String(date.getDate()) })),
  h('span', { class: 'day-kcal', text: day?.count ? num(day.calories) : '' }));
  if (!day?.count) button.classList.add('inactive');
  if (day?.planned) button.classList.add('has-plan');
  if (sameDay(date, new Date())) button.classList.add('today');
  return button;
}

function weekdayHeader() {
  const sunday = new Date(2023, 0, 1);
  return h('div', { class: 'weekdays', 'aria-hidden': 'true' },
    Array.from({ length: 7 }, (_, i) => h('span', { text: WEEKDAY.format(addDays(sunday, (i + state.settings.weekStart) % 7)) })));
}

function renderMonth(grid) {
  const { start, end } = period();
  const lead = (start.getDay() - state.settings.weekStart + 7) % 7;
  const count = Math.round((end - start) / 86_400_000);
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('span', { class: 'day blank' }));
  for (let i = 0; i < count; i++) cells.push(dayButton(addDays(start, i), 38, 4));
  grid.append(weekdayHeader(), h('div', { class: 'month-grid' }, cells));
}

function renderWeek(grid) {
  const { start } = period();
  const wrap = h('div', { class: 'week-grid' });
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const day = cal.days.get(dayKey(date));
    const card = h('button', {
      type: 'button', class: 'week-day', 'aria-pressed': String(sameDay(date, cal.selected)),
      'aria-label': dayLabel(date, day), 'data-key': dayKey(date),
    },
    h('span', { class: 'week-name', text: WEEKDAY.format(date) }),
    h('span', { class: 'week-date', text: SHORT.format(date) }),
    h('span', { class: 'day-ring big', style: { '--size': '72px' } },
      ring({ value: day?.calories ?? 0, limit: limit(), size: 72, stroke: 7, decorative: true }),
      h('span', { class: 'day-num', text: day?.count ? num(day.calories) : '–' })),
    h('span', { class: 'week-kcal', text: day?.count ? 'kcal' : 'No records' }),
    day?.count ? h('span', { class: 'week-macros', text: `P ${Math.round(day.protein)} · C ${Math.round(day.carbs)} · F ${Math.round(day.fat)}` }) : null,
    day?.planned ? h('span', { class: 'week-plan', text: `${plural(day.planned, 'meal')} planned` }) : null);
    if (!day?.count) card.classList.add('inactive');
    if (sameDay(date, new Date())) card.classList.add('today');
    wrap.append(card);
  }
  grid.append(wrap);
}

function renderYear(grid) {
  const year = period().start.getFullYear();
  const wrap = h('div', { class: 'year-grid' });
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const lead = (first.getDay() - state.settings.weekStart + 7) % 7;
    const count = new Date(year, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(h('span', { class: 'mini blank' }));
    for (let i = 1; i <= count; i++) {
      const date = new Date(year, m, i);
      const day = cal.days.get(dayKey(date));
      const cell = h('span', {
        class: `mini lv${level(day)}`, 'data-key': dayKey(date),
        title: `${SHORT.format(date)}: ${day?.count ? kcal(day.calories) : 'no records'}`,
      });
      if (sameDay(date, new Date())) cell.classList.add('today');
      if (sameDay(date, cal.selected)) cell.classList.add('selected');
      cells.push(cell);
    }
    wrap.append(h('div', { class: 'mini-month' },
      h('button', { type: 'button', class: 'mini-title', text: first.toLocaleDateString([], { month: 'long' }), 'data-month': String(m) }),
      h('div', { class: 'mini-grid' }, cells)));
  }
  grid.append(wrap);
}

function renderGrid() {
  const grid = clear($('#cal-grid'));
  grid.dataset.zoom = cal.zoom;
  if (cal.zoom === 'month') renderMonth(grid);
  else if (cal.zoom === 'week') renderWeek(grid);
  else renderYear(grid);
}

function renderToolbar() {
  $('#cal-title').textContent = title();
  for (const button of document.querySelectorAll('#cal-zoom [data-zoom]')) {
    button.setAttribute('aria-pressed', String(button.dataset.zoom === cal.zoom));
  }
  $('#cal-zoom-in').disabled = cal.zoom === 'week';
  $('#cal-zoom-out').disabled = cal.zoom === 'year';
}

function relativeDay(date) {
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

function renderDetail() {
  const box = clear($('#cal-detail'));
  const date = cal.selected;
  const header = h('div', { class: 'detail-head' },
    h('h2', { class: 'card-title', text: LONG.format(date) }),
    h('p', { class: 'card-desc', text: relativeDay(date) }));
  if (!cal.detail || cal.detail.key !== dayKey(date)) {
    box.append(header, h('p', { class: 'hint', text: 'Loading…' }));
    return;
  }
  const { eaten, totals, planned } = cal.detail;
  const left = limit() - totals.calories;
  const status = !eaten.length
    ? h('p', { class: 'limit', text: 'Nothing recorded' })
    : left >= 0
      ? h('p', { class: 'limit ok', text: `${num(left)} kcal left of ${num(limit())}` })
      : h('p', { class: 'limit over', text: `${num(-left)} kcal over your ${num(limit())} limit` });

  box.append(
    header,
    h('div', { class: 'item-top' },
      h('div', { class: 'ring-wrap' },
        ring({ value: totals.calories, limit: limit(), size: 92, stroke: 9, label: `${num(totals.calories)} of ${num(limit())} calories` }),
        h('div', { class: 'ring-center' }, h('strong', { text: num(totals.calories) }), h('span', { text: 'kcal' }))),
      h('div', { class: 'totals-side' }, status,
        h('p', { class: 'macro-line', text: `Protein ${Math.round(totals.protein)} g · Carbs ${Math.round(totals.carbs)} g · Fat ${Math.round(totals.fat)} g` }))));

  box.append(h('h3', { class: 'sub-title', text: 'Eaten' }));
  if (!eaten.length) box.append(h('p', { class: 'hint', text: 'No food recorded for this day.' }));
  else {
    box.append(h('ul', { class: 'list' }, eaten.map((food) => h('li', { class: 'row compact' },
      h('span', { class: 'dot', style: { '--dot': colorOf(food) } }),
      h('div', { class: 'row-main' }, h('strong', { text: food.name }), h('span', { class: 'row-sub', text: `${amountLabel(food)} · ${timeLabel(food.eatenAt)}` })),
      h('span', { class: 'row-kcal', text: kcal(food.calories) }),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': `Remove ${food.name}`, title: 'Remove',
        onclick: async () => { try { await api.deleteFood(food.id); emit('mutated'); } catch (err) { toast(err.message, true); } },
      }, '×')))));
  }

  box.append(h('h3', { class: 'sub-title', text: 'Planned' }));
  if (!planned.length) box.append(h('p', { class: 'hint', text: 'No meals planned for this day.' }));
  else {
    box.append(h('p', { class: 'hint', text: 'Tap a meal to see it on your plate.' }));
    // The whole row (not the remove button) opens the meal on the plate, see-through.
    box.append(h('ul', { class: 'list' }, planned.map((meal) => h('li', { class: 'row compact' },
      h('button', {
        type: 'button', class: 'row-open', title: 'Show on the plate',
        'aria-label': `Show ${meal.name} on the plate`,
        onclick: () => emit('preview-meal', meal),
      },
      h('span', { class: 'dot ring', style: { '--dot': colorOf(meal.items[0]) } }),
      h('div', { class: 'row-main' }, h('strong', { text: meal.name }),
        h('span', { class: 'row-sub', text: `${timeLabel(meal.scheduledAt)} · ${meal.items.map((i) => i.name).join(', ')}` })),
      h('span', { class: 'row-kcal', text: kcal(meal.totals.calories) }),
      h('span', { class: 'row-go', 'aria-hidden': 'true', text: '›' })),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': `Remove ${meal.name}`, title: 'Remove',
        onclick: async () => { try { await api.deleteMeal(meal.id); emit('mutated'); } catch (err) { toast(err.message, true); } },
      }, '×')))));
  }

  const future = startOfDay(date) > startOfDay(new Date());
  box.append(h('div', { class: 'row-buttons' },
    !future && h('button', { type: 'button', class: 'btn btn-secondary', text: 'Add food to this day', onclick: () => emit('open-sheet', { tab: 'log', date }) }),
    h('button', { type: 'button', class: 'btn btn-secondary', text: 'Plan meals…', onclick: () => emit('open-sheet', { tab: 'plan', date, repeat: true }) })));
}

async function show() {
  renderToolbar();
  renderGrid();
  renderDetail();
  await loadMonths();
  renderToolbar();
  renderGrid();
  await loadDetail();
}

/* ------------------------------------------------------------- navigation */

function selectDefault() {
  if (inPeriod(cal.selected)) return;
  const today = startOfDay(new Date());
  cal.selected = inPeriod(today) ? today : period().start;
  cal.detail = null;
}

function step(delta) {
  const a = cal.anchor;
  if (cal.zoom === 'year') cal.anchor = new Date(a.getFullYear() + delta, a.getMonth(), 1);
  else if (cal.zoom === 'month') cal.anchor = new Date(a.getFullYear(), a.getMonth() + delta, 1);
  else cal.anchor = addDays(a, 7 * delta);
  selectDefault();
  show();
}

function goToday() {
  cal.anchor = startOfDay(new Date());
  cal.selected = cal.anchor;
  cal.detail = null;
  show();
}

function setZoom(next) {
  if (next === cal.zoom) return;
  const today = startOfDay(new Date());
  if (next === 'week') {
    // Zoom in to the week of the selected day (else today, else the first of the month).
    cal.anchor = inPeriod(cal.selected) ? cal.selected : inPeriod(today) ? today : period().start;
    cal.selected = cal.anchor;
  } else if (next === 'month') {
    if (cal.zoom === 'year') {
      cal.anchor = cal.selected.getFullYear() === cal.anchor.getFullYear() ? cal.selected : new Date(cal.anchor.getFullYear(), today.getFullYear() === cal.anchor.getFullYear() ? today.getMonth() : 0, 1);
    }
  }
  cal.zoom = next;
  selectDefault();
  show();
}

function zoom(direction) {
  const next = LEVELS[Math.min(LEVELS.length - 1, Math.max(0, LEVELS.indexOf(cal.zoom) + direction))];
  setZoom(next);
}

function selectDay(date) {
  cal.selected = startOfDay(date);
  cal.detail = null;
  renderGrid();
  $('#cal-grid').querySelector(`[data-key="${dayKey(cal.selected)}"]`)?.focus({ preventScroll: true });
  renderDetail();
  loadDetail();
}

/** Called each time the calendar screen opens: back to the current month. */
export function enterCalendar() {
  cal.opened = true;
  cal.zoom = 'month';
  cal.anchor = startOfDay(new Date());
  cal.selected = cal.anchor;
  cal.detail = null;
  clear($('#cal-detail'));
  show();
}

export function initCalendar() {
  const view = $('#view-calendar');

  $('#cal-prev').addEventListener('click', () => step(-1));
  $('#cal-next').addEventListener('click', () => step(1));
  $('#cal-today').addEventListener('click', goToday);
  $('#cal-zoom-in').addEventListener('click', () => zoom(1));
  $('#cal-zoom-out').addEventListener('click', () => zoom(-1));
  $('#cal-plan').addEventListener('click', () => emit('open-sheet', { tab: 'plan', date: cal.selected, repeat: true }));
  for (const button of document.querySelectorAll('#cal-zoom [data-zoom]')) {
    button.addEventListener('click', () => setZoom(button.dataset.zoom));
  }

  // Click a day to select it; double-click (or tap twice) to zoom in to its week.
  const grid = $('#cal-grid');
  grid.addEventListener('click', (event) => {
    const month = event.target.closest('[data-month]');
    if (month) {
      cal.anchor = new Date(cal.anchor.getFullYear(), Number(month.dataset.month), 1);
      cal.zoom = 'month';
      cal.selected = cal.anchor;
      selectDefault();
      show();
      return;
    }
    const cell = event.target.closest('[data-key]');
    if (!cell) return;
    const [y, m, d] = cell.dataset.key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (cal.zoom === 'year') {
      cal.anchor = date;
      cal.zoom = 'month';
      cal.selected = date;
      show();
    } else {
      selectDay(date);
    }
  });
  grid.addEventListener('dblclick', (event) => {
    const cell = event.target.closest('.day[data-key]');
    if (!cell || cal.zoom !== 'month') return;
    const [y, m, d] = cell.dataset.key.split('-').map(Number);
    cal.anchor = new Date(y, m - 1, d);
    cal.selected = cal.anchor;
    setZoom('week');
  });

  // Up/down arrows move through time (left goes back to home, handled by nav).
  nav.register('calendar', {
    onArrow(dir, source) {
      if (source !== 'key') return false;
      if (dir === 'up') { step(-1); return true; }
      if (dir === 'down') { step(1); return true; }
      return false;
    },
  });

  document.addEventListener('keydown', (event) => {
    if (nav.current !== 'calendar' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if ($('dialog[open]') || event.target.closest?.('input, textarea, select')) return;
    const key = event.key;
    if (key === '+' || key === '=') zoom(1);
    else if (key === '-' || key === '_') zoom(-1);
    else if (key === 'PageUp') step(-1);
    else if (key === 'PageDown') step(1);
    else if (key === 't' || key === 'T') goToday();
    else return;
    event.preventDefault();
  });

  // Ctrl + wheel (and trackpad pinch, which browsers report as ctrl + wheel) zooms.
  let wheelLock = 0;
  view.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (Date.now() < wheelLock) return;
    wheelLock = Date.now() + 350;
    zoom(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  // Two-finger pinch on a phone.
  let pinch = null;
  const spread = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  view.addEventListener('touchstart', (event) => {
    if (event.touches.length === 2) pinch = { start: spread(event.touches), done: false };
  }, { passive: true });
  view.addEventListener('touchmove', (event) => {
    if (!pinch || pinch.done || event.touches.length !== 2) return;
    const ratio = spread(event.touches) / pinch.start;
    if (ratio > 1.3) { pinch.done = true; zoom(1); } else if (ratio < 0.75) { pinch.done = true; zoom(-1); }
  }, { passive: true });
  view.addEventListener('touchend', (event) => { if (event.touches.length < 2) pinch = null; }, { passive: true });

  on('mutated', invalidate);
  on('settings-changed', (keys) => {
    if (cal.opened && keys.some((k) => ['calorieLimit', 'weekStart'].includes(k))) {
      if (keys.includes('weekStart')) selectDefault();
      show();
    }
  });
}
