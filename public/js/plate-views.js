import { api } from './api.js';
import { SOURCE_SHORT } from './disclosure.js';
import { clear, h } from './dom.js';
import { openEat } from './eat-view.js';
import {
  amountLabel, colorOf, energySplit, isTodaysMeal, kcal, num, plural, timeLabel, toast, whenLabel,
} from './format.js';
import { nav } from './nav.js';
import { NUTRIENTS, formatAmount, percentDV, sumMicros } from './nutrients.js';
import { ring } from './ring.js';
import {
  emit, plateItems, plateView, state,
} from './state.js';

// Two screens that explain what is on the plate:
//   items  (up arrow)   - one food at a time, left/right arrows step through them
//   totals (down arrow) - the macros of the whole plate against the daily calorie limit,
//                         with the foods or the vitamins and minerals underneath

const $ = (selector) => document.querySelector(selector);
// A planned food knows its meal (mealId, mealAt); only a food planned for today can be confirmed as eaten.
const dueToday = (item) => item.ghost === true && isTodaysMeal({ scheduledAt: item.mealAt });
const mealOf = (view, item) => view.meals.find((meal) => meal.id === item.mealId);

const MACROS = [
  { key: 'protein', label: 'Protein', cls: 'p' },
  { key: 'carbs', label: 'Carbs', cls: 'c' },
  { key: 'fat', label: 'Fat', cls: 'f' },
];

let index = 0;
let microOpen = false;    // items screen: is the "Vitamins & minerals" section open?
let totalsTab = 'foods';  // totals screen: 'foods' | 'micros'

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

/* ------------------------------------------------------ vitamins and minerals */

function microRow(nutrient, amount, partial) {
  const pct = percentDV(nutrient.key, amount);
  const over = nutrient.limit && pct > 100;
  return h('div', { class: 'micro-row' },
    h('span', { class: 'micro-name', text: nutrient.label }),
    h('span', { class: 'micro-amount', text: formatAmount(nutrient.key, amount) + (partial ? ' *' : '') }),
    h('span', { class: 'meter' }, h('span', { class: `meter-fill ${over ? 'over' : 'v'}`, style: { '--w': `${Math.min(pct, 100)}%` } })),
    h('span', { class: `macro-pct${over ? ' over' : ''}`, text: `${pct}%` }));
}

/**
 * Vitamins and minerals for a list of foods (one food on the items screen, the whole plate on
 * the totals screen). Only nutrients that at least one food lists are shown; a nutrient that
 * some of the foods leave out gets a * because its real total may be higher.
 */
function microRows(foods) {
  const { count, totals, known } = sumMicros(foods);
  const shown = NUTRIENTS.filter((n) => known[n.key]);
  if (!shown.length) {
    return h('p', { class: 'hint', text: count > 1
      ? 'None of these foods list vitamins or minerals. Foods from the built-in list and the Restaurants search usually do.'
      : 'This food does not list vitamins or minerals. Foods from the built-in list and the Restaurants search usually do.' });
  }
  const partial = (n) => known[n.key] < count;
  const group = (title, group) => {
    const members = shown.filter((n) => n.group === group);
    return members.length ? [h('h4', { class: 'micro-group', text: title }), ...members.map((n) => microRow(n, totals[n.key], partial(n)))] : [];
  };
  return h('div', { class: 'micro-rows' },
    group('Vitamins', 'vitamin'), group('Minerals', 'mineral'),
    h('p', { class: 'fineprint-left', text: `Percent of the FDA Daily Value (adult, 2,000 calories; sodium is a limit).${shown.some(partial) ? ' * Not listed for every food, so the real amount may be higher.' : ''} ${SOURCE_SHORT}` }));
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
    $('#items-eat').hidden = true;
    $('#items-add').hidden = false;
    return;
  }
  $('#items-add').hidden = true;

  index = Math.min(Math.max(index, 0), items.length - 1);
  const item = items[index];
  const view = plateView();
  const planned = item.ghost === true; // this food is only planned (see-through on the plate), not eaten yet
  const plateCalories = view.totals.calories;
  const split = energySplit(item);
  const share = plateCalories ? item.calories / plateCalories : 0;

  $('#items-count').textContent = `Item ${index + 1} of ${items.length}`;
  $('#items-title').textContent = item.name;
  $('#items-sub').textContent = planned
    ? `${amountLabel(item)} · planned for ${whenLabel(item.mealAt)}${view.meals.length > 1 ? ` (${item.mealName})` : ''}`
    : `${amountLabel(item)} · eaten at ${timeLabel(item.eatenAt)}`;

  clear(body).append(
    h('div', { class: 'item-top' },
      ringWithLabel({ value: item.calories, limit: plateCalories, size: 96, stroke: 9, label: `${Math.round(share * 100)}% of the plate's calories` },
        num(item.calories), 'kcal'),
      h('div', { class: 'macro-rows' }, MACROS.map((m) => macroRow(m.label, item[m.key], split[m.key], m.cls)))),
    h('p', { class: 'share', text: `${Math.round(share * 100)}% of this ${view.mode === 'planned' && !view.eatenCount && view.meals.length === 1 ? 'meal' : 'plate'}'s calories` }),
    h('details', { class: 'micro-box', open: microOpen, ontoggle: (e) => { microOpen = e.currentTarget.open; } },
      h('summary', { text: `Vitamins & minerals${Object.keys(item.micros ?? {}).length ? ` · ${Object.keys(item.micros).length} listed` : ''}` }),
      microRows([item])));

  if (many) {
    items.forEach((it, i) => {
      dots.append(h('button', {
        type: 'button', class: 'dot-btn', 'aria-label': `Item ${i + 1}: ${it.name}`, 'aria-current': String(i === index),
        style: { '--dot': colorOf(it) },
        onclick: () => setItem(i),
      }));
    });
  }

  // A planned food is confirmed as eaten on its own (only on the day it is planned for); an eaten one can be removed.
  const eat = $('#items-eat');
  eat.hidden = !dueToday(item);
  eat.onclick = () => openEat(mealOf(view, item), item.mealIndex);
  eat.setAttribute('aria-label', `Confirm eaten: ${item.name}`);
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
  scrollToTop('items'); // every food starts at the top of its card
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

/**
 * Puts a macro screen's scrolling areas back at the top: the card itself, and on the totals screen
 * the lists inside it. Called whenever the screen is shown, a different food is picked, or the
 * totals tab changes, so the calories and macros are always the first thing you see.
 */
export function scrollToTop(view) {
  const root = $(`#view-${view}`);
  if (!root) return;
  for (const node of root.querySelectorAll('.panel-card, .mini-list, .micro-list')) node.scrollTop = 0;
}

/* ------------------------------------------------------------------- totals */

const TAB_ORDER = ['foods', 'micros'];   // left to right
const EASE = 'cubic-bezier(0.22, 0.8, 0.24, 1)';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let swapToken = 0;

/** The two tab buttons live outside the swapped content, so they stay put (and keep focus) while it changes. */
function totalsTabs() {
  const tabs = $('#totals-tabs');
  if (!tabs.childElementCount) {
    for (const id of TAB_ORDER) tabs.append(h('button', { type: 'button', class: 'seg', 'data-tab': id, onclick: () => setTotalsTab(id) }));
  }
  return tabs;
}

/**
 * Rebuilds #totals-body with `render`, easing from the old content to the new instead of cutting:
 * a copy of the old content slides away while the new slides in from the side its tab is on, and
 * the card grows or shrinks to fit (the plate above follows along). `direction` is +1 when moving right.
 */
function swapTotals(render, direction) {
  const body = $('#totals-body');
  const card = body.parentElement;
  const token = ++swapToken;
  for (const old of card.querySelectorAll('.swap-ghost')) old.remove();
  for (const running of body.getAnimations()) running.cancel();
  if (reduceMotion.matches || !body.offsetHeight) { render(); return; }

  const cardBox = card.getBoundingClientRect();
  const before = body.getBoundingClientRect();
  const ghost = body.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('swap-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    left: `${before.left - cardBox.left - card.clientLeft}px`, top: `${before.top - cardBox.top - card.clientTop}px`,
    width: `${before.width}px`, height: `${before.height}px`,
  });
  card.append(ghost);

  render();
  const after = body.getBoundingClientRect();

  const slide = 28 * direction;
  const gone = () => ghost.remove();
  ghost.animate(
    [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${-slide}px)` }],
    { duration: 200, easing: 'ease-in', fill: 'forwards' },
  ).finished.then(gone, gone);
  body.animate(
    [{ opacity: 0, transform: `translateX(${slide}px)` }, { opacity: 1, transform: 'translateX(0)' }],
    { duration: 300, delay: 60, easing: EASE, fill: 'backwards' },
  );
  if (Math.abs(after.height - before.height) > 1) {
    Object.assign(body.style, { flex: '0 0 auto', overflow: 'hidden' });
    const settle = () => { if (token === swapToken) { body.style.flex = ''; body.style.overflow = ''; } };
    body.animate([{ height: `${before.height}px` }, { height: `${after.height}px` }], { duration: 320, easing: EASE })
      .finished.then(settle, settle);
  }
}

/** Switches between "On the plate" and "Vitamins & minerals" (a click, a left/right arrow, or a swipe). */
function setTotalsTab(tab) {
  if (totalsTab === tab) return;
  const direction = TAB_ORDER.indexOf(tab) > TAB_ORDER.indexOf(totalsTab) ? 1 : -1;
  swapTotals(() => { totalsTab = tab; renderTotals(); scrollToTop('totals'); }, direction);
  $('#nav-status').textContent = tab === 'micros' ? 'Vitamins and minerals' : 'Foods on the plate';
}

export function renderTotals() {
  const d = state.data;
  const body = clear($('#totals-body'));
  const tabs = totalsTabs();
  tabs.hidden = true;
  if (!d) return;
  const view = plateView();
  const planned = view.mode === 'planned';
  const mixed = planned && view.eatenCount > 0; // some foods already eaten today (solid), the rest of the meal still see-through
  const confirmable = view.items.some(dueToday); // each planned food of a meal for today has its own Confirm eaten
  const one = view.meals.length === 1;
  const { totals, items: list } = view;
  const limit = state.settings.calorieLimit;
  const split = energySplit(totals);
  const left = limit - totals.calories;

  $('#totals-title').textContent = planned && !mixed && one ? `${view.meal.name}: planned totals` : 'Plate totals';
  $('#totals-sub').textContent = view.mode === 'empty'
    ? 'Nothing on the plate yet'
    : mixed
      ? `${view.eatenCount} eaten · ${list.length - view.eatenCount} still planned (${view.meals.map((meal) => meal.name).join(', ')})`
      : planned
        ? (one ? `${plural(list.length, 'item')} · ${whenLabel(view.meal.scheduledAt)}` : `${plural(list.length, 'item')} in ${view.meals.length} planned meals`)
        : `${plural(list.length, 'item')} eaten today`;

  const status = left >= 0
    ? h('p', { class: 'limit ok', text: `${num(left)} kcal left of ${num(limit)}` })
    : h('p', { class: 'limit over', text: `${num(-left)} kcal over your ${num(limit)} limit` });

  // The vitamins list needs room, so on that tab the ring and bars shrink to one line.
  body.append(totalsTab === 'micros' && list.length
    ? h('p', { class: 'macro-line' }, h('strong', { text: `${num(totals.calories)} kcal` }),
      ` · P ${totals.protein} g · C ${totals.carbs} g · F ${totals.fat} g · `,
      h('span', { class: left >= 0 ? 'limit ok' : 'limit over', text: left >= 0 ? `${num(left)} left` : `${num(-left)} over` }))
    : h('div', { class: 'item-top' },
      ringWithLabel({ value: totals.calories, limit, size: 104, stroke: 10, label: `${num(totals.calories)} of ${num(limit)} calories` },
        num(totals.calories), 'kcal'),
      h('div', { class: 'totals-side' }, status,
        h('div', { class: 'macro-rows' }, MACROS.map((m) => macroRow(m.label, totals[m.key], split[m.key], m.cls))))));

  if (list.length) {
    const total = totals.calories || 1;
    tabs.hidden = false;
    const labels = { foods: planned && !mixed && one ? 'In this meal' : 'On the plate', micros: 'Vitamins & minerals' };
    for (const button of tabs.children) {
      button.textContent = labels[button.dataset.tab];
      button.setAttribute('aria-pressed', String(totalsTab === button.dataset.tab));
    }
    // A see-through food has a hollow dot and, on the day it is planned for, its own Confirm eaten button; once
    // some foods are eaten, those say so, so the two kinds line up.
    const row = (item) => {
      const toEat = item.ghost === true;
      return h('li', { class: toEat ? 'planned' : '' },
        h('span', { class: toEat ? 'dot ring' : 'dot', style: { '--dot': colorOf(item) } }),
        h('span', { class: 'mini-name', text: item.name }),
        meter(item.calories / total, 'a'),
        h('span', { class: 'mini-kcal', text: kcal(item.calories) }),
        dueToday(item)
          ? h('button', {
            type: 'button', class: 'btn btn-primary eat-item', text: 'Confirm',
            'aria-label': `Confirm eaten: ${item.name}`, title: 'Confirm eaten: set the time and calories',
            onclick: () => openEat(mealOf(view, item), item.mealIndex),
          })
          : confirmable && !toEat ? h('span', { class: 'mini-tag', text: 'Eaten' }) : null);
    };
    body.append(
      totalsTab === 'micros'
        ? h('div', { class: 'micro-list' }, microRows(list))
        : h('ul', { class: confirmable ? 'mini-list has-action' : 'mini-list' }, list.map(row)),
      totalsTab === 'foods'
        ? h('p', { class: 'fineprint-left', text: `${confirmable ? 'Tap Confirm when you eat a food. It turns solid on the plate, and the rest of the meal stays see-through. ' : ''}${SOURCE_SHORT}` })
        : null);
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

  // On the totals screen left shows the foods and right shows the vitamins and minerals.
  nav.register('totals', {
    onArrow(dir) {
      if (dir !== 'left' && dir !== 'right') return false;
      if (!plateView().items.length) return false; // no tabs to switch between on an empty plate
      setTotalsTab(dir === 'left' ? 'foods' : 'micros');
      return true;
    },
  });
}
