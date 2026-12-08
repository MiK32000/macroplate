import { api } from './api.js';
import { clear, h, svg } from './dom.js';
import {
  colorOf, kcal, num, plural, toLocalInput, toast, whenLabel,
} from './format.js';
import { createAmount } from './amount.js';
import { appleDevice, dictationTips } from './dictation.js';
import { macrosFor, withLabelNumbers } from './foods.js';
import { perHundred } from './nutrients.js';
import { createPicker } from './picker.js';
import {
  describeAmount, fitPortion, genericPortions, lookupPortions, presetPortions,
} from './portions.js';
import { createRepeat } from './sheet.js';
import {
  createRecognizer, describeSpeechError, idleStatus, speechSupported,
} from './speech.js';
import { emit, state } from './state.js';
import { field } from './ui.js';
import { VOICE_EXAMPLES, parseVoice } from './voice-parse.js';

// Voice (or typed) input for logging what you ate and for planning meals.
//   1. Listen: say or type a sentence.
//   2. Review: see what was understood, fix anything, then save. Nothing is saved before this.

const $ = (selector) => document.querySelector(selector);
const dialog = $('#voice');

const GRAMS_PER = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };

let recognizer = null;
let draft = null; // { parsed, intent, items }
let nextKey = 1;

/* ----------------------------------------------------------------- foods */

const round1 = (n) => Math.round(n * 10) / 10;
const keyWords = (s) => new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => w.replace(/s$/, '')));
const sharesWord = (a, b) => { const B = keyWords(b); return [...keyWords(a)].some((w) => B.has(w)); };
const macrosOf = (food) => macrosFor(food.per100, food.grams);

// options are the units the amount can be counted in (slices, cups, oz...).
const fromPreset = (preset, grams) => ({
  name: preset.name, category: preset.category, color: preset.color ?? null, variant: preset.variant ?? null, grams, per100: preset.per100,
  options: presetPortions(preset),
});

const fromLookup = (item, grams) => ({
  name: [item.brand, item.name].filter(Boolean).join(' ').slice(0, 80),
  category: item.category, color: item.color ?? null, variant: item.variant ?? null, grams, per100: withLabelNumbers(item).per100,
  options: lookupPortions(item.serving ? [{ label: item.serving.label, grams: item.serving.grams }] : [], item.category),
});

const optionsOf = (food) => food.options ?? genericPortions(food.category);

/** How the amount reads in the plain units ("2 slices"), or null when it is just grams. */
function portionOf(food) {
  const { option, count } = fitPortion(optionsOf(food), food.grams);
  return describeAmount(option, count);
}

/** A food as the server wants it: macros worked out for the chosen grams. */
const toApiFood = (food) => {
  const grams = Math.min(5000, Math.max(1, round1(food.grams)));
  const portion = portionOf({ ...food, grams });
  return {
    name: food.name, category: food.category, color: food.color, variant: food.variant,
    grams, ...(portion ? { portion } : {}), ...macrosFor(food.per100, grams),
  };
};

/** How many grams of a looked-up food was meant: weights as said, otherwise a count of its serving. */
async function gramsForLookup(item, pick) {
  if (item.unit && GRAMS_PER[item.unit]) return round1((item.quantity ?? 1) * GRAMS_PER[item.unit]);
  let each = pick.serving?.grams;
  if (!each) {
    try {
      const { portions } = await api.portions(pick.fdcId);
      each = portions[0]?.grams;
    } catch { /* fall through to 100 g */ }
  }
  return round1((item.quantity ?? 1) * (each ?? 100));
}

async function resolve(item) {
  if (item.preset && !item.brand) {
    item.food = fromPreset(item.preset, item.grams);
    item.status = 'ready';
    return;
  }
  if (!item.phrase && !item.brand) { item.status = 'missing'; item.note = 'Tap Change to say what this was.'; return; }
  item.status = 'loading';
  try {
    const { results } = await api.lookup(item.phrase || item.brand, item.brand);
    item.candidates = results.slice(0, 6);
    // With a restaurant named, take its top result, but never swap a plain food ("eggs") for an
    // unrelated menu item: that only happens when the names share a word.
    const pick = item.brand
      ? results.find((r) => r.brand === item.brand && (!item.preset || sharesWord(item.phrase, r.name)))
      : results[0];
    if (pick) {
      item.food = fromLookup(pick, await gramsForLookup(item, pick));
      item.status = 'ready';
      item.note = pick.type === 'Branded' || !pick.brand ? 'Closest match: check it is right.' : '';
    } else if (item.preset) {
      item.food = fromPreset(item.preset, item.grams);
      item.status = 'ready';
      item.note = `No ${item.brand} listing found, so this is a generic ${item.preset.name.toLowerCase()}.`;
    } else if (results[0]) {
      item.food = fromLookup(results[0], await gramsForLookup(item, results[0]));
      item.status = 'ready';
      item.note = `No ${item.brand ?? 'exact'} match, so this is the closest thing found.`;
    } else {
      item.status = 'missing';
      item.note = 'Not found. Tap Change to search.';
    }
  } catch (err) {
    if (item.preset) {
      item.food = fromPreset(item.preset, item.grams);
      item.status = 'ready';
      item.note = `${err.message} Used a generic ${item.preset.name.toLowerCase()}.`;
    } else {
      item.status = 'missing';
      item.note = err.message;
    }
  }
}

const makeItem = (parsedItem) => ({
  key: nextKey++, ...parsedItem, food: null, status: 'loading', note: '', candidates: [], editing: false,
});

/* ----------------------------------------------------------- listen step */

const TIP_KEY = 'mp-dictation-tip';
const tipHidden = () => { try { return localStorage.getItem(TIP_KEY) === 'hidden'; } catch { return false; } };
const rememberTip = (hidden) => {
  try { if (hidden) localStorage.setItem(TIP_KEY, 'hidden'); else localStorage.removeItem(TIP_KEY); } catch { /* private mode: it just comes back next time */ }
};

/**
 * On iPhone, iPad and Mac: a card that recommends the device's own keyboard dictation (it works in
 * every browser there and is steadier than the page's microphone button) and says how to turn it on.
 * It can be closed; closing is remembered, and a small link brings it back. Null on other devices.
 */
function dictationTip(device) {
  const tips = dictationTips(device);
  if (!tips) return null;
  const slot = h('div', { class: 'tip-slot' });
  const show = () => {
    clear(slot).append(h('aside', { class: 'tip-card', role: 'note', 'aria-label': 'Dictation tip' },
      h('div', { class: 'tip-head' },
        h('strong', { text: tips.title }),
        h('button', {
          type: 'button', class: 'icon-btn', 'aria-label': 'Close this tip', title: 'Close',
          onclick: () => { rememberTip(true); hide(); slot.querySelector('button')?.focus(); },
        }, '×')),
      h('ol', { class: 'tip-steps' }, tips.steps.map((step) => h('li', { text: step }))),
      h('details', { class: 'tip-more' },
        h('summary', { text: 'No microphone key?' }),
        h('p', { class: 'field-hint', text: tips.setup }))));
  };
  const hide = () => {
    clear(slot).append(h('button', { type: 'button', class: 'btn-link tip-again', text: 'Show dictation tips', onclick: () => { rememberTip(false); show(); } }));
  };
  if (tipHidden()) hide(); else show();
  return slot;
}

function buildListenStep() {
  const status = h('p', { class: 'voice-status', role: 'status' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const box = h('textarea', {
    class: 'input voice-text', rows: '4', 'aria-label': 'What you said',
    placeholder: 'Say or type what you ate, or what to plan. For example: “I had two eggs and toast for breakfast”.',
  });
  const mic = h('button', { type: 'button', class: 'mic-big', 'aria-pressed': 'false', 'aria-label': 'Start listening' }, micIcon(28));
  const review = h('button', { type: 'button', class: 'btn btn-primary btn-block', text: 'Review' });

  const supported = speechSupported();
  mic.hidden = !supported;
  // iPhone, iPad and Mac: the keyboard's own dictation comes first, the microphone button here is the backup.
  const device = appleDevice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
  const tip = dictationTip(device);

  const paint = (listening) => {
    mic.classList.toggle('listening', listening);
    mic.setAttribute('aria-pressed', String(listening));
    mic.setAttribute('aria-label', listening ? 'Stop listening' : 'Start listening');
    status.textContent = listening
      ? 'Listening… tell me what you ate or want to plan.'
      : device && supported ? 'Or use the microphone button here and say a sentence.' : idleStatus();
  };
  paint(false);

  recognizer = createRecognizer({
    onText: (text) => { box.value = text; },
    onState: (state_) => paint(state_ === 'listening'),
    onError: (code) => { error.textContent = describeSpeechError(code); },
  });

  mic.addEventListener('click', () => {
    error.textContent = '';
    if (recognizer.listening) recognizer.stop();
    else recognizer.start(box.value);
  });
  box.addEventListener('input', () => { if (recognizer.listening) recognizer.stop(); error.textContent = ''; });
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) review.click();
  });

  review.addEventListener('click', () => {
    recognizer.stop();
    const text = box.value.trim();
    if (!text) { error.textContent = 'Say or type something first.'; return; }
    startReview(text);
  });

  const examples = h('div', { class: 'chips', role: 'group', 'aria-label': 'Examples' },
    VOICE_EXAMPLES.map((text) => h('button', { type: 'button', class: 'chip', text: `“${text}”`, onclick: () => { box.value = text; box.focus(); } })));

  const view = h('div', { class: 'voice-listen' },
    tip, status, h('div', { class: 'mic-row' }, mic), box, error, review,
    h('p', { class: 'field-hint', text: 'Try one of these:' }), examples,
    h('p', { class: 'fineprint-left', text: 'Your browser turns speech into text with its own speech service. MacroPlate receives only the text and does not record or keep your voice.' }));

  // On Apple devices, opening the screen brings up the keyboard (with its dictation key) instead of
  // starting the page's microphone; elsewhere the page starts listening right away.
  return { view, box, start: () => { if (supported && !device) recognizer.start(''); else box.focus(); } };
}

const micIcon = (size) => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' },
  svg('path', {
    d: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0M12 17v4m-3 0h6',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }));

/* ----------------------------------------------------------- review step */

function startReview(text) {
  const parsed = parseVoice(text, { now: new Date(), settings: state.settings });
  draft = { parsed, intent: parsed.intent, items: parsed.items.map(makeItem) };
  renderReview();
  Promise.all(draft.items.map(async (item) => { await resolve(item); renderItems(); })).then(renderItems);
}

let reviewEls = null;

function renderReview() {
  const { parsed } = draft;
  const body = clear($('#voice-body'));

  const when = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(parsed.when) });
  const mealName = h('input', { class: 'input', type: 'text', maxlength: '60', placeholder: 'e.g. Lunch', value: parsed.meal ?? '' });
  const repeat = createRepeat(when, Boolean(parsed.repeat), parsed.repeat ?? {});
  const error = h('p', { class: 'form-error', role: 'alert' });
  const list = h('ul', { class: 'review-list' });
  const total = h('p', { class: 'review-total' });
  const addPanel = h('div', { class: 'review-add', hidden: true });
  const save = h('button', { type: 'button', class: 'btn btn-primary btn-block' });

  const intentButtons = [['eaten', 'I ate this'], ['plan', 'Plan it']].map(([id, label]) => {
    const button = h('button', { type: 'button', class: 'seg', text: label, 'aria-pressed': String(draft.intent === id) });
    button.addEventListener('click', () => setIntent(id));
    return button;
  });
  const planFields = h('div', { class: 'plan-fields' }, field('Meal name', mealName), repeat.el);

  function setIntent(id) {
    draft.intent = id;
    intentButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(['eaten', 'plan'][i] === id)));
    planFields.hidden = id !== 'plan';
    save.textContent = id === 'plan' ? 'Save plan' : 'Add to my plate';
    // keep the time sensible when the mode flips
    const t = new Date(when.value).getTime();
    if (id === 'plan' && !(t > Date.now())) {
      const soon = new Date(Date.now() + 30 * 60_000);
      soon.setMinutes(Math.ceil(soon.getMinutes() / 30) * 30, 0, 0);
      when.value = toLocalInput(soon);
      when.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (id === 'eaten' && t > Date.now() + 10 * 60_000) {
      when.value = toLocalInput(new Date());
    }
  }

  reviewEls = { list, total, addPanel, when, mealName, repeat, error, save };

  const addBtn = h('button', { type: 'button', class: 'btn btn-secondary', text: 'Add another food' });
  addBtn.addEventListener('click', () => openAddPanel());

  body.append(
    h('p', { class: 'voice-heard' }, h('span', { class: 'field-label', text: 'I heard' }), h('q', { text: parsed.text })),
    ...parsed.warnings.map((w) => h('p', { class: 'hint', text: w })),
    h('div', { class: 'segmented', role: 'group', 'aria-label': 'What to do' }, intentButtons),
    field('When', when),
    planFields,
    h('h3', { class: 'sub-title', text: 'Foods' }),
    list, total, addBtn, addPanel, error,
    h('div', { class: 'row-buttons' },
      h('button', { type: 'button', class: 'btn btn-ghost', text: 'Back', onclick: () => openListen(draft.parsed.text) }),
      save));
  setIntent(draft.intent);
  save.addEventListener('click', doSave);
  renderItems();
}

function renderItems() {
  if (!reviewEls) return;
  const { list, total } = reviewEls;
  clear(list);
  if (!draft.items.length) list.append(h('li', { class: 'empty', text: 'No foods yet. Add one below.' }));
  const pending = draft.items.some((i) => i.status === 'loading');
  // The total is worked out again from the foods as they are now, so it follows the amount boxes.
  const totalText = () => {
    if (pending) return 'Looking things up…';
    const foods = draft.items.filter((i) => i.food);
    if (!draft.items.length) return '';
    return `Total: ${kcal(foods.reduce((sum, i) => sum + macrosOf(i.food).calories, 0))} for ${plural(foods.length, 'food')}`;
  };

  for (const item of draft.items) {
    const food = item.food;

    const kcalEl = h('span', { class: 'row-kcal', text: food ? kcal(macrosOf(food).calories) : '' });
    let amount = null;
    if (food) {
      const start = fitPortion(optionsOf(food), food.grams);
      amount = createAmount({
        options: optionsOf(food), option: start.option, count: start.count, compact: true, label: `${food.name}: `,
        onChange: () => {
          const g = amount.grams();
          if (!(g >= 1)) return; // wait for a real amount
          food.grams = Math.min(5000, round1(g));
          kcalEl.textContent = kcal(macrosOf(food).calories);
          total.textContent = totalText();
        },
      });
    }

    const row = h('li', { class: 'review-item' },
      h('div', { class: 'row compact' },
        h('span', { class: 'dot', style: { '--dot': food ? colorOf(food) : 'var(--muted)' } }),
        h('div', { class: 'row-main' },
          h('strong', { text: food?.name ?? (item.status === 'loading' ? `Looking up “${item.phrase || item.brand}”…` : `“${item.heard}”`) }),
          h('span', { class: `row-sub${item.status === 'missing' ? ' warn' : ''}`, text: item.note || (food ? `from “${item.heard}”` : '') })),
        kcalEl,
        h('button', { type: 'button', class: 'btn-link', text: item.editing ? 'Cancel' : 'Change', onclick: () => { item.editing = !item.editing; renderItems(); } }),
        h('button', {
          type: 'button', class: 'icon-btn', 'aria-label': `Remove ${food?.name ?? item.heard}`, title: 'Remove',
          onclick: () => { draft.items = draft.items.filter((x) => x !== item); renderItems(); },
        }, '×'),
        amount?.el)); // on a line of its own under the name, so the count and unit have room

    if (item.editing) row.append(changePanel(item));
    list.append(row);
  }
  total.textContent = totalText();
}

/** Lets the user swap an item for something else: other matches, or a fresh search. */
function changePanel(item) {
  const picker = createPicker();
  picker.prefill({ text: item.phrase, brand: item.brand });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const others = item.candidates.length
    ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Other matches' },
      item.candidates.map((c) => h('button', {
        type: 'button', class: 'chip', text: `${c.brand ? `${c.brand} ` : ''}${c.name}`,
        onclick: async () => {
          item.food = fromLookup(c, await gramsForLookup(item, c));
          item.status = 'ready';
          item.note = '';
          item.editing = false;
          renderItems();
        },
      })))
    : null;
  const use = h('button', { type: 'button', class: 'btn btn-secondary btn-block', text: 'Use this food' });
  use.addEventListener('click', () => {
    try {
      const picked = picker.get();
      picker.remember().then((kept) => { if (kept) toast(kept, kept.startsWith('Not saved')); });
      item.food = { ...picked, per100: per100Of(picked) };
      item.status = 'ready';
      item.note = '';
      item.editing = false;
      renderItems();
    } catch (err) { error.textContent = err.message; }
  });
  return h('div', { class: 'change-panel' }, others && h('p', { class: 'field-hint', text: 'Other matches:' }), others, picker.el, error, use);
}

/** The picker returns macros for an amount; keep per-100 g values so the grams box can rescale them. */
function per100Of(food) {
  const k = food.grams > 0 ? 100 / food.grams : 0;
  const micros = perHundred(food.micros, food.grams);
  return {
    calories: food.calories * k, protein: food.protein * k, carbs: food.carbs * k, fat: food.fat * k,
    ...(micros ? { micros } : {}),
  };
}

function openAddPanel() {
  const { addPanel } = reviewEls;
  clear(addPanel);
  addPanel.hidden = false;
  const picker = createPicker();
  const error = h('p', { class: 'form-error', role: 'alert' });
  const add = h('button', { type: 'button', class: 'btn btn-secondary btn-block', text: 'Add to this list' });
  add.addEventListener('click', () => {
    try {
      const picked = picker.get();
      picker.remember().then((kept) => { if (kept) toast(kept, kept.startsWith('Not saved')); });
      draft.items.push({
        key: nextKey++, heard: picked.name, phrase: picked.name, brand: null, preset: null, quantity: null, unit: null, size: null,
        grams: picked.grams, food: { ...picked, per100: per100Of(picked) }, status: 'ready', note: '', candidates: [], editing: false,
      });
      addPanel.hidden = true;
      clear(addPanel);
      renderItems();
    } catch (err) { error.textContent = err.message; }
  });
  addPanel.append(picker.el, error, add);
}

async function doSave() {
  const { error, save, when, mealName, repeat } = reviewEls;
  error.textContent = '';
  const ready = draft.items.filter((i) => i.food);
  if (draft.items.some((i) => i.status === 'loading')) { error.textContent = 'Still looking things up. One moment.'; return; }
  if (!ready.length) { error.textContent = 'There is nothing to save yet. Add a food first.'; return; }
  const at = new Date(when.value).getTime();
  if (Number.isNaN(at)) { error.textContent = 'Pick a date and time.'; return; }

  save.disabled = true;
  try {
    if (draft.intent === 'eaten') {
      for (const item of [...ready]) {
        await api.addFood({ ...toApiFood(item.food), eatenAt: at });
        draft.items = draft.items.filter((x) => x !== item); // saved: never save it twice if a later one fails
      }
      dialog.close();
      toast(`${plural(ready.length, 'food')} added to your plate`);
    } else {
      const name = mealName.value.trim() || draft.parsed.meal || 'Meal';
      const foods = ready.map((i) => toApiFood(i.food));
      if (repeat.enabled()) {
        const { times, error: problem } = repeat.compute();
        if (problem) throw new Error(problem);
        if (!times.length) throw new Error('No upcoming days match.');
        await api.addMealSpan({ name, items: foods, times });
        toast(`${plural(times.length, 'meal')} planned`);
      } else {
        await api.addMeal({ name, scheduledAt: at, items: foods });
        toast(`${name} planned for ${whenLabel(at)}`);
      }
      dialog.close();
    }
    emit('mutated');
  } catch (err) {
    error.textContent = draft.intent === 'eaten' && draft.items.length < ready.length
      ? `${err.message} The foods above this one were saved; the rest are still listed.`
      : err.message;
    renderItems();
  } finally {
    save.disabled = false;
  }
}

/* ------------------------------------------------------------- open/close */

function openListen(text = '') {
  reviewEls = null;
  const step = buildListenStep();
  clear($('#voice-body')).append(step.view);
  if (text) step.box.value = text;
  return step;
}

/** Opens the voice dialog and starts listening right away (a tap on the mic button counts as the permission gesture). */
export function openVoice() {
  draft = null;
  const step = openListen('');
  dialog.showModal();
  step.start();
}

export function initVoice() {
  $('#voice-btn').addEventListener('click', openVoice);
  $('#voice-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { recognizer?.abort(); reviewEls = null; });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
}
