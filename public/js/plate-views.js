import { api } from './api.js';
import { clear, h } from './dom.js';
import {
  colorOf, energySplit, kcal, num, plural, timeLabel, toast, whenLabel,
} from './format.js';
import { nav } from './nav.js';
import { ring } from './ring.js';
import { emit, plateItems, state } from './state.js';

// Two screens that explain what is on the plate:
//   items  (up arrow)   - one food at a time, left/right arrows step through them
//   totals (down arrow) - the macros of the whole plate against the daily calorie limit

const $ = (selector) => document.querySelector(selector);
const MACROS = [
  { key: 'protein', label: 'Protein', cls: 'p' },
  { key: 'carbs', label: 'Carbs', cls: 'c' },
  { key: 'fat', label: 'Fat', cls: 'f' },
];

let index = 0;

const meter = (fraction, cls) =>
  h('span', { class: 'meter' }, h('span', { class: `meter-fill ${cls}`, style: { '--w': `${Math.round(fraction * 100)}%` } }));

function macroRow(label, grams, fraction, cls) {
  return h('div', { class: 'macro-row' },
    h('span', { class: `macro-name ${cls}`, text: label }),
    h('span', { class: 'macro-grams', text: `${Math.round(grams * 10) / 10} g` }),
    meter(fraction, cls),
    h('span', { class: 'macro-pct', text: `${Math.round(fraction * 100)}%` }));
}

function ringWithLabel(args, big, small) {
  return h('div', { class: 'ring-wrap' }, ring(args),
    h('div', { class: 'ring-center' }, h('strong', { text: big }), h('span', { text: small })));
}

/* -------------------------------------------------------------------- items */

export function currentItemIndex() { return index; }

export function renderItems({ animate = null } = {}) {
  const d = state.data;
  const items = plateItems();
  const body = $('#items-body');
  const dots = clear($('#items-dots'));
  const remove = $('#items-remove');
  const many = items.length > 1;
  $('#items-prev').hidden = !many;
  $('#items-next').hidden = !many;

  if (!d || !items.length) {
    $('#items-count').textContent = 'No items';
    $('#items-title').textContent = 'Nothing on the plate';
    $('#items-sub').textContent = 'Add food, or plan a meal, to see its macros here.';
    clear(body);
    remove.hidden = true;
    $('#items-add').hidden = false;
    return;
  }
  $('#items-add').hidden = true;

  index = Math.min(Math.max(index, 0), items.length - 1);
  const item = items[index];
  const planned = d.mode === 'planned';
  const plateCalories = planned ? d.next.totals.calories : d.totals.calories;
  const split = energySplit(item);
  const share = plateCalories ? item.calories / plateCalories : 0;

  $('#items-count').textContent = `Item ${index + 1} of ${items.length}`;
  $('#items-title').textContent = item.name;
  $('#items-sub').textContent = planned
    ? `${item.grams} g · planned for ${whenLabel(d.next.scheduledAt)}`
    : `${item.grams} g · eaten at ${timeLabel(item.eatenAt)}`;

  clear(body).append(
    h('div', { class: 'item-top' },
      ringWithLabel({ value: item.calories, limit: plateCalories, size: 96, stroke: 9, label: `${Math.round(share * 100)}% of the plate's calories` },
        num(item.calories), 'kcal'),
      h('div', { class: 'macro-rows' }, MACROS.map((m) => macroRow(m.label, item[m.key], split[m.key], m.cls)))),
    h('p', { class: 'share', text: `${Math.round(share * 100)}% of this ${planned ? 'meal' : 'plate'}'s calories` }));

  if (many) {
    items.forEach((it, i) => {
      dots.append(h('button', {
        type: 'button', class: 'dot-btn', 'aria-label': `Item ${i + 1}: ${it.name}`, 'aria-current': String(i === index),
        style: { '--dot': colorOf(it) },
        onclick: () => setItem(i),
      }));
    });
  }

  remove.hidden = planned;
  remove.onclick = async () => {
    try {
      await api.deleteFood(item.id);
      toast(`${item.name} removed`);
      emit('mutated');
    } catch (err) {
      toast(err.message, true);
    }
  };

  if (animate) {
    $('#items-card-body').animate(
      [{ opacity: 0, transform: `translateX(${animate * 28}px)` }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: 240, easing: 'ease-out' },
    );
  }
}

function setItem(next, direction = 0) {
  const items = plateItems();
  if (!items.length) return;
  index = ((next % items.length) + items.length) % items.length;
  state.scene?.focusItem(index);
  renderItems({ animate: direction || 1 });
  document.querySelector('#nav-status').textContent = `Item ${index + 1} of ${items.length}: ${items[index].name}`;
}

export function stepItem(delta) {
  if (plateItems().length < 2) return;
  setItem(index + delta, delta);
}

export function resetItems() {
  index = 0;
  state.scene?.focusItem(0);
}

/* ------------------------------------------------------------------- totals */

export function renderTotals() {
  const d = state.data;
  const body = clear($('#totals-body'));
  if (!d) return;
  const planned = d.mode === 'planned';
  const totals = planned ? d.next.totals : d.totals;
  const list = planned ? d.next.items : d.eaten;
  const limit = state.settings.calorieLimit;
  const split = energySplit(totals);
  const left = limit - totals.calories;

  $('#totals-title').textContent = planned ? `${d.next.name}: planned totals` : 'Plate totals';
  $('#totals-sub').textContent = d.mode === 'empty'
    ? 'Nothing on the plate yet'
    : planned
      ? `${plural(list.length, 'item')} · ${whenLabel(d.next.scheduledAt)}`
      : `${plural(list.length, 'item')} eaten today`;

  const status = left >= 0
    ? h('p', { class: 'limit ok', text: `${num(left)} kcal left of ${num(limit)}` })
    : h('p', { class: 'limit over', text: `${num(-left)} kcal over your ${num(limit)} limit` });

  body.append(
    h('div', { class: 'item-top' },
      ringWithLabel({ value: totals.calories, limit, size: 104, stroke: 10, label: `${num(totals.calories)} of ${num(limit)} calories` },
        num(totals.calories), 'kcal'),
      h('div', { class: 'totals-side' }, status,
        h('div', { class: 'macro-rows' }, MACROS.map((m) => macroRow(m.label, totals[m.key], split[m.key], m.cls))))));

  if (list.length) {
    const total = totals.calories || 1;
    body.append(
      h('h3', { class: 'sub-title', text: planned ? 'In this meal' : 'What is on the plate' }),
      h('ul', { class: 'mini-list' }, list.map((item) => h('li', {},
        h('span', { class: 'dot', style: { '--dot': colorOf(item) } }),
        h('span', { class: 'mini-name', text: item.name }),
        meter(item.calories / total, 'a'),
        h('span', { class: 'mini-kcal', text: kcal(item.calories) })))));
  }
}

/* ------------------------------------------------------------------ wiring */

export function initPlateViews() {
  $('#items-prev').addEventListener('click', () => stepItem(-1));
  $('#items-next').addEventListener('click', () => stepItem(1));
  $('#items-add').addEventListener('click', () => emit('open-sheet', { tab: 'log' }));

  // Left/right step through foods; the vertical arrow back to home is handled by nav.
  nav.register('items', {
    onArrow(dir) {
      if (dir === 'left') { stepItem(-1); return true; }
      if (dir === 'right') { stepItem(1); return true; }
      return false;
    },
  });
}
