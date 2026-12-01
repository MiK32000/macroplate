import { api } from './api.js';
import { clear, h } from './dom.js';
import {
  addDays, colorOf, kcal, plural, sameDay, startOfDay, toLocalInput, toast, whenLabel,
} from './format.js';
import { CATEGORIES, CATEGORY_META, PRESETS, macrosFor, servingFor } from './foods.js';
import { emit, on as onEvent, state } from './state.js';

// The bottom sheet for logging food you ate ("I ate this") and planning meals ("Plan a meal").
// A planned meal can repeat over a span of days.

const $ = (selector) => document.querySelector(selector);
const sheet = $('#sheet');
const DAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function chip(label, color, pressed, onClick) {
  return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pressed), onclick: onClick },
    color && h('span', { class: 'dot', style: { '--dot': color } }), label);
}

function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), input,
    hint && h('span', { class: 'field-hint', text: hint }));
}

const numberInput = (value, extra = {}) =>
  h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', step: 'any', value, ...extra });

/** Food chooser shared by both tabs. Amounts start at the user's default serving sizes. */
function createPicker() {
  let selected = null; // { kind: 'preset', preset } | { kind: 'custom' }
  let read = null;     // returns the current food entry from the detail inputs

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Search foods…', autocomplete: 'off', 'aria-label': 'Search foods',
  });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Foods' });
  const detail = h('div', { class: 'detail' });
  const root = h('div', { class: 'picker' }, search, chips, detail);

  function renderChips() {
    const q = search.value.trim().toLowerCase();
    clear(chips);
    for (const preset of PRESETS) {
      if (q && !preset.name.toLowerCase().includes(q)) continue;
      chips.append(chip(preset.name, preset.color ?? CATEGORY_META[preset.category].color,
        selected?.preset === preset, () => choose({ kind: 'preset', preset })));
    }
    chips.append(chip('Custom food…', null, selected?.kind === 'custom', () => choose({ kind: 'custom' })));
  }

  function renderDetail() {
    clear(detail);
    read = null;
    if (!selected) {
      detail.append(h('p', { class: 'hint', text: 'Pick a food above, or add your own.' }));
      return;
    }
    if (selected.kind === 'preset') {
      const p = selected.preset;
      const own = servingFor(p, state.settings);
      const grams = numberInput(own, { min: '1', max: '5000', 'aria-label': `Grams of ${p.name}` });
      const summary = h('p', { class: 'macro-summary' });
      const update = () => {
        const m = macrosFor(p.per100, grams.value);
        summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g`;
      };
      grams.addEventListener('input', update);
      update();
      detail.append(
        field(`${p.name}: amount (g)`, grams, own !== p.serving ? `Your default serving (usual: ${p.serving} g).` : undefined),
        summary);
      read = () => ({
        name: p.name, category: p.category, color: p.color ?? null, variant: p.variant ?? null,
        grams: Number(grams.value), ...macrosFor(p.per100, grams.value),
      });
    } else {
      const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'e.g. Grandma’s lasagna' });
      const category = h('select', { class: 'input' },
        CATEGORIES.map((c) => h('option', { value: c, text: CATEGORY_META[c].label })));
      category.value = 'other';
      const grams = numberInput('', { min: '1', max: '5000', placeholder: '150' });
      const calories = numberInput('', { placeholder: '0' });
      const protein = numberInput('', { placeholder: '0' });
      const carbs = numberInput('', { placeholder: '0' });
      const fat = numberInput('', { placeholder: '0' });
      detail.append(
        field('Name', name),
        h('div', { class: 'grid-2' }, field('Looks like', category), field('Amount (g)', grams)),
        h('p', { class: 'hint', text: 'Totals for the amount you ate:' }),
        h('div', { class: 'grid-4' }, field('Calories', calories), field('Protein g', protein), field('Carbs g', carbs), field('Fat g', fat)),
      );
      read = () => ({
        name: name.value.trim(), category: category.value, color: null, variant: null,
        grams: Number(grams.value), calories: Number(calories.value || 0),
        protein: Number(protein.value || 0), carbs: Number(carbs.value || 0), fat: Number(fat.value || 0),
      });
    }
  }

  function choose(next) {
    selected = next;
    renderChips();
    renderDetail();
  }

  search.addEventListener('input', renderChips);
  renderChips();
  renderDetail();

  return {
    el: root,
    /** The chosen food with its amount, or throws an Error with a message for the user. */
    get() {
      if (!selected) throw new Error('Pick a food first.');
      const food = read();
      if (!food.name) throw new Error('Give your food a name.');
      if (!(food.grams >= 1)) throw new Error('Enter how many grams.');
      return food;
    },
    reset() {
      selected = null;
      search.value = '';
      renderChips();
      renderDetail();
    },
  };
}

/* --------------------------------------------------------------- log a food */

function defaultEatenTime(date) {
  if (!date || sameDay(date, new Date())) return new Date();
  const noon = new Date(date);
  noon.setHours(12, 0, 0, 0);
  return noon;
}

function buildLogPanel(opts) {
  const picker = createPicker();
  const when = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(defaultEatenTime(opts.date)) });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Add to my plate' });

  const form = h('form', {
    class: 'sheet-panel',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      submit.disabled = true;
      try {
        const food = picker.get();
        const eatenAt = new Date(when.value).getTime();
        if (Number.isNaN(eatenAt)) throw new Error('Pick when you ate it.');
        await api.addFood({ ...food, eatenAt });
        sheet.close();
        toast(`${food.name} added to your plate`);
        emit('mutated');
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    },
  }, picker.el, field('When did you eat it?', when), error, submit);
  form.id = 'panel-log';
  return form;
}

/* ------------------------------------------------------------ plan a meal */

function defaultPlanTime(date) {
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 60_000);
  soon.setMinutes(Math.ceil(soon.getMinutes() / 30) * 30, 0, 0);
  if (!date || startOfDay(date) <= startOfDay(now)) return soon;
  const noon = new Date(date);
  noon.setHours(12, 0, 0, 0);
  return noon;
}

/** The repeat-over-a-span controls. `times()` returns the meal times in ms, or null if repeat is off. */
function createRepeat(whenInput, startOn) {
  const on = h('input', { type: 'checkbox', class: 'switch', checked: startOn });
  const until = h('input', { class: 'input', type: 'date' });
  const days = new Set([0, 1, 2, 3, 4, 5, 6]);
  const summary = h('p', { class: 'hint' });
  const dayButtons = DAY_NAMES.map((label, i) => {
    const button = h('button', { type: 'button', class: 'day-chip', text: label, 'aria-label': DAY_LONG[i], 'aria-pressed': 'true' });
    button.addEventListener('click', () => {
      if (days.has(i) && days.size === 1) return; // keep at least one day
      if (days.has(i)) days.delete(i); else days.add(i);
      button.setAttribute('aria-pressed', String(days.has(i)));
      update();
    });
    return button;
  });
  const options = h('div', { class: 'repeat-options' },
    field('Repeat until', until),
    h('div', { class: 'field' }, h('span', { class: 'field-label', text: 'On these days' }), h('div', { class: 'day-chips' }, dayButtons)),
    summary);

  function compute() {
    const first = new Date(whenInput.value);
    const last = new Date(`${until.value}T00:00`);
    if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return { times: [], skipped: 0, error: 'Pick a start time and an end date.' };
    if (last < startOfDay(first)) return { times: [], skipped: 0, error: 'The end date is before the start.' };
    if ((last - startOfDay(first)) / 86_400_000 > 365) return { times: [], skipped: 0, error: 'A plan can cover at most a year.' };
    const times = [];
    let skipped = 0;
    for (let d = startOfDay(first); d <= last; d = addDays(d, 1)) {
      if (!days.has(d.getDay())) continue;
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), first.getHours(), first.getMinutes()).getTime();
      if (t < Date.now()) skipped += 1; else times.push(t);
    }
    if (times.length > 200) return { times, skipped, error: 'That is more than 200 meals. Shorten the span.' };
    return { times, skipped, error: null };
  }

  function update() {
    options.hidden = !on.checked;
    if (!on.checked) return;
    const { times, skipped, error } = compute();
    if (error) summary.textContent = error;
    else if (!times.length) summary.textContent = 'No upcoming days match.';
    else {
      const last = new Date(times.at(-1));
      summary.textContent = `${plural(times.length, 'meal')}, ${whenLabel(times[0])} to ${last.toLocaleDateString([], { month: 'short', day: 'numeric' })}`
        + (skipped ? ` (${skipped} already past, skipped)` : '');
    }
  }
  const sync = () => {
    // Default the end date to a week after the start whenever it is empty or before the start.
    const first = new Date(whenInput.value);
    if (!Number.isNaN(first.getTime()) && (!until.value || new Date(`${until.value}T00:00`) < startOfDay(first))) {
      until.value = toLocalInput(addDays(first, 6)).slice(0, 10);
    }
    update();
  };
  on.addEventListener('change', sync);
  until.addEventListener('input', update);
  whenInput.addEventListener('input', sync);
  sync();

  return {
    el: h('div', { class: 'repeat' },
      h('label', { class: 'toggle-row' }, h('span', { class: 'toggle-text' },
        h('span', { class: 'toggle-label', text: 'Repeat over a span of days' }),
        h('span', { class: 'field-hint', text: 'Plan the same meal for several days, like lunch every weekday.' })), on),
      options),
    enabled: () => on.checked,
    compute,
  };
}

function buildPlanPanel(opts) {
  const items = [];
  const picker = createPicker();
  const name = h('input', { class: 'input', type: 'text', maxlength: '60', placeholder: 'e.g. Lunch' });
  const when = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(defaultPlanTime(opts.date)) });
  const repeat = createRepeat(when, Boolean(opts.repeat));

  const list = h('ul', { class: 'plan-items' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const addBtn = h('button', { class: 'btn btn-secondary btn-block', type: 'button', text: 'Add food to this meal' });
  const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Save planned meal' });

  function renderItems() {
    clear(list);
    items.forEach((item, index) => {
      list.append(h('li', { class: 'row compact' },
        h('span', { class: 'dot', style: { '--dot': colorOf(item) } }),
        h('div', { class: 'row-main' }, h('strong', { text: item.name }), h('span', { class: 'row-sub', text: `${item.grams} g` })),
        h('span', { class: 'row-kcal', text: kcal(item.calories) }),
        h('button', {
          type: 'button', class: 'icon-btn', 'aria-label': `Remove ${item.name}`, title: 'Remove',
          onclick: () => { items.splice(index, 1); renderItems(); },
        }, '×')));
    });
  }

  addBtn.addEventListener('click', () => {
    error.textContent = '';
    try {
      items.push(picker.get());
      picker.reset();
      renderItems();
    } catch (err) {
      error.textContent = err.message;
    }
  });

  const form = h('form', {
    class: 'sheet-panel',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      submit.disabled = true;
      try {
        if (!items.length) throw new Error('Add at least one food to the meal.');
        const mealName = name.value.trim() || 'Meal';
        if (repeat.enabled()) {
          const { times, error: problem } = repeat.compute();
          if (problem) throw new Error(problem);
          if (!times.length) throw new Error('No upcoming days match.');
          await api.addMealSpan({ name: mealName, items, times });
          sheet.close();
          toast(`${plural(times.length, 'meal')} planned`);
        } else {
          const scheduledAt = new Date(when.value).getTime();
          if (Number.isNaN(scheduledAt)) throw new Error('Pick when you plan to eat.');
          await api.addMeal({ name: mealName, scheduledAt, items });
          sheet.close();
          toast(`${mealName} planned for ${whenLabel(scheduledAt)}`);
        }
        emit('mutated');
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('div', { class: 'grid-2' }, field('Meal name', name), field('First meal', when)),
  repeat.el,
  h('h3', { class: 'sub-title', text: 'Foods in this meal' }),
  list,
  picker.el, addBtn, error, submit);
  form.id = 'panel-plan';
  form.hidden = true;
  return form;
}

/* ------------------------------------------------------------------ wiring */

function setTab(tab) {
  for (const button of document.querySelectorAll('#sheet-tabs [role="tab"]')) {
    button.setAttribute('aria-selected', String(button.dataset.tab === tab));
  }
  $('#panel-log').hidden = tab !== 'log';
  $('#panel-plan').hidden = tab !== 'plan';
}

/** opts: { tab: 'log' | 'plan', date?: Date (day to add to / plan for), repeat?: boolean } */
export function openSheet(opts = {}) {
  clear($('#sheet-body')).append(buildLogPanel(opts), buildPlanPanel(opts));
  setTab(opts.tab ?? 'log');
  sheet.showModal();
}

export function initSheet() {
  $('#add-btn').addEventListener('click', () => openSheet({ tab: 'log' }));
  $('#sheet-close').addEventListener('click', () => sheet.close());
  for (const button of document.querySelectorAll('#sheet-tabs [role="tab"]')) {
    button.addEventListener('click', () => setTab(button.dataset.tab));
  }
  // A click on the dimmed backdrop lands on the <dialog> element itself.
  sheet.addEventListener('click', (event) => { if (event.target === sheet) sheet.close(); });
  onEvent('open-sheet', (opts) => openSheet(opts));
}
