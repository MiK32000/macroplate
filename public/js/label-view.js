import { api } from './api.js';
import { local } from './data/local.js';
import { per100FromServing } from './data/labels.js';
import { clear, h } from './dom.js';
import { kcal, toast } from './format.js';
import {
  PRESETS, builtInNumbers, useLabels, withLabelNumbers,
} from './foods.js';
import { labelWarnings } from './label-parse.js';
import { closeReader, previewImage, readLabelPhoto } from './label-scan.js';
import { NUTRIENTS } from './nutrients.js';
import { emit } from './state.js';
import { isTouchDevice } from './touch-lock.js';
import { field, numberInput } from './ui.js';

// "Update a food from its label" (Settings). Pick a food, take or choose a photo of its Nutrition Facts, and
// the numbers are read off it on this device. They are only ever a first guess: every number is shown in a form
// to check against the photo and correct, and nothing is saved until the person presses Save.
//
// The first time, a warning explains that reading a photo can make mistakes and asks the person to confirm.

const $ = (selector) => document.querySelector(selector);
const ACK = 'labelWarningAck'; // when the person confirmed the warning (kept on this device, per account)

const dialog = $('#label');
const warning = $('#label-warn');
let session = 0; // bumped whenever the dialog closes or starts over, so a slow reading cannot land in the wrong place

const per100Text = (n) => `${Math.round(n.calories)} kcal · P ${Math.round(n.protein * 10) / 10} g · C ${Math.round(n.carbs * 10) / 10} g · F ${Math.round(n.fat * 10) / 10} g`;
const numberOrNull = (input) => (input.value.trim() === '' || !Number.isFinite(Number(input.value)) ? null : Number(input.value));

/* ------------------------------------------------------------ the warning */

/** The first-use warning. Resolves true when the person confirms they understand, false when they back out. */
function askWarning() {
  return new Promise((resolve) => {
    let answer = false;
    const yes = h('button', {
      type: 'button', class: 'btn btn-primary btn-block', text: 'I understand, continue',
      onclick: () => { answer = true; warning.close(); },
    });
    const no = h('button', { type: 'button', class: 'btn btn-ghost btn-block', text: 'Cancel', onclick: () => warning.close() });
    clear($('#label-warn-body')).append(h('div', { class: 'sheet-panel' },
      h('p', { class: 'warn-lead', text: 'Reading a nutrition label from a photo can make mistakes.' }),
      h('ul', { class: 'warn-list' },
        h('li', { text: 'A blurry photo, glare, a curved package or small print can turn a 5 into a 6, or make it miss a line altogether.' }),
        h('li', { text: 'You will see every number it read, next to your photo, before anything is saved. Please check each one against the label and fix any that are wrong.' }),
        h('li', { text: 'For the best results: lay the label flat, fill the frame with just the Nutrition Facts panel, use good light and hold steady.' })),
      h('p', { class: 'field-hint', text: 'The photo is read on this device. It is not uploaded and not kept. The first time, the reader loads about 7 MB, which your browser then remembers.' }),
      h('div', { class: 'row-buttons' }, yes, no)));
    warning.addEventListener('close', () => resolve(answer), { once: true });
    warning.showModal();
  });
}

/* ------------------------------------------------------------- the dialog */

const body = () => clear($('#label-body'));

/** Step 1: which food is the label for? Everyday foods are listed at once; restaurant and packaged foods are searched. */
function renderPick(my) {
  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Search foods…', autocomplete: 'off', 'aria-label': 'Search for the food to update',
  });
  const list = h('div', { class: 'results', 'aria-live': 'polite' });
  const status = h('p', { class: 'hint' });
  const webButton = h('button', { type: 'button', class: 'btn btn-secondary', text: 'Search restaurants & packaged foods' });
  let mode = 'foods';

  const row = (name, sub, per100, onclick) => h('button', { type: 'button', class: 'result', onclick },
    h('span', { class: 'result-main' }, h('strong', { text: name }), h('span', { class: 'result-sub', text: sub })),
    h('span', { class: 'result-kcal', text: `${Math.round(per100.calories)} kcal / 100 g` }));

  function showFoods() {
    mode = 'foods';
    const q = search.value.trim().toLowerCase();
    clear(list);
    status.textContent = '';
    const shown = PRESETS.filter((p) => !q || p.name.toLowerCase().includes(q));
    for (const p of shown) {
      list.append(row(p.name, p.labeled ? 'Updated from a label' : 'Everyday food', p.per100, () => {
        renderPhoto(my, { id: p.id, name: p.name, per100: p.per100, builtIn: builtInNumbers(p) });
      }));
    }
    if (!shown.length) status.textContent = 'No everyday food matches. Try the search for restaurant and packaged foods below.';
    webButton.hidden = q.length < 2;
  }

  async function searchWeb() {
    const q = search.value.trim();
    if (q.length < 2) return;
    mode = 'web';
    clear(list);
    status.textContent = 'Searching…';
    try {
      const { results } = await api.lookup(q);
      if (my !== session || mode !== 'web') return;
      status.textContent = results.length ? 'Pick the food your label belongs to.' : 'Nothing found. Try other words.';
      for (const raw of results) {
        const item = withLabelNumbers(raw);
        list.append(row(item.name, item.labeled ? 'Updated from a label' : (item.brand ?? 'Everyday food'), item.per100, () => {
          renderPhoto(my, {
            id: item.id, name: [item.brand, item.name].filter(Boolean).join(' ').slice(0, 80), per100: item.per100, builtIn: raw.per100,
          });
        }));
      }
    } catch (err) {
      if (my === session && mode === 'web') status.textContent = err.message;
    }
  }

  search.addEventListener('input', showFoods);
  webButton.addEventListener('click', searchWeb);
  body().append(h('div', { class: 'sheet-panel' },
    h('p', { class: 'hint', text: 'Which food is this label for? Its numbers will be replaced by the ones on the label.' }),
    search, list, status, webButton,
    h('p', { class: 'field-hint', text: 'Works for any food in the list, whether or not it shows vitamins and minerals, and for restaurant and packaged foods. Meals you already logged keep the numbers they had.' })));
  showFoods();
  search.focus();
}

/** Step 2: a photo of the label, from the camera or from files. */
function renderPhoto(my, food, note = '') {
  const status = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const error = h('p', { class: 'form-error', role: 'alert', text: note });
  const preview = h('div', { class: 'label-photo', hidden: true });
  const buttons = [];

  const pick = (capture) => {
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
    if (capture) input.setAttribute('capture', 'environment'); // on a phone this opens the camera
    input.addEventListener('change', () => { if (input.files?.[0]) scan(input.files[0]); });
    return input;
  };
  const cameraInput = pick(true);
  const fileInput = pick(false);

  async function scan(file) {
    error.textContent = '';
    for (const b of buttons) b.disabled = true;
    status.textContent = 'Opening the picture…';
    try {
      clear(preview).append(await previewImage(file));
      preview.hidden = false;
      const { values } = await readLabelPhoto(file, (text) => { if (my === session) status.textContent = text; });
      if (my !== session) return;
      renderReview(my, food, values, preview.firstChild);
    } catch (err) {
      if (my !== session) return;
      status.textContent = '';
      error.textContent = err.message;
      for (const b of buttons) b.disabled = false;
    }
  }

  const take = h('button', { type: 'button', class: 'btn btn-primary', text: 'Take a photo', onclick: () => cameraInput.click() });
  const files = h('button', {
    type: 'button', class: isTouchDevice() ? 'btn btn-secondary' : 'btn btn-primary', text: isTouchDevice() ? 'Choose from files' : 'Choose a photo…',
    onclick: () => fileInput.click(),
  });
  const typed = h('button', { type: 'button', class: 'btn-link', text: 'Type the numbers instead', onclick: () => renderReview(my, food, null, null) });
  const back = h('button', { type: 'button', class: 'btn-link', text: 'Change food', onclick: () => renderPick(my) });
  buttons.push(take, files, typed, back);
  take.hidden = !isTouchDevice(); // a computer has no camera app to open: it gets the file chooser

  body().append(h('div', { class: 'sheet-panel' },
    h('p', { class: 'detail-title' }, h('strong', { text: food.name }), ' ', back),
    h('ul', { class: 'warn-list' },
      h('li', { text: 'Photograph the Nutrition Facts panel, flat and straight on, filling most of the frame.' }),
      h('li', { text: 'Good light, no glare, and hold steady until it is sharp.' })),
    h('div', { class: 'row-buttons' }, take, files), cameraInput, fileInput,
    preview, status, error,
    h('p', { class: 'field-hint', text: 'The photo is read on this device and never uploaded. The first time, the reader loads about 7 MB.' }),
    typed));
}

/** Step 3: every number as read, to check against the photo, fix, and then save. */
function renderReview(my, food, values, photo) {
  const v = values ?? { servingGrams: null, calories: null, protein: null, carbs: null, fat: null, micros: {}, guessed: [], servingText: null, servingIsMl: false };
  const flagged = new Set(v.guessed ?? []);
  const nothing = values && !['servingGrams', 'calories', 'protein', 'carbs', 'fat'].some((k) => Number.isFinite(v[k])) && !Object.keys(v.micros).length;

  const box = (key, value, extra = {}) => {
    const input = numberInput(Number.isFinite(value) ? String(value) : '', { placeholder: '', ...extra });
    if (values && (!Number.isFinite(value) || flagged.has(key))) input.classList.add('is-flagged');
    return input;
  };
  const hintFor = (key, value) => {
    if (!values) return undefined;
    if (!Number.isFinite(value)) return 'Not read. Type it from the label.';
    return flagged.has(key) ? 'Check this one.' : undefined;
  };

  const serving = box('servingGrams', v.servingGrams, { min: '1', max: '5000', 'aria-label': 'Serving size in grams' });
  const calories = box('calories', v.calories);
  const protein = box('protein', v.protein);
  const carbs = box('carbs', v.carbs);
  const fat = box('fat', v.fat);
  const micro = Object.fromEntries(NUTRIENTS.map((n) => [n.key, numberInput(Number.isFinite(v.micros[n.key]) ? String(v.micros[n.key]) : '', { placeholder: '—', 'aria-label': `${n.label} (${n.unit}) per serving` })]));
  for (const n of NUTRIENTS) if (flagged.has(n.key)) micro[n.key].classList.add('is-flagged');

  const checks = h('ul', { class: 'warn-list label-checks', 'aria-live': 'polite' });
  const compare = h('div', { class: 'label-compare' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const save = h('button', { type: 'submit', class: 'btn btn-primary btn-block', text: 'Save these numbers' });
  let acknowledged = false; // warnings were shown and the person pressed Save once

  const read = () => ({
    servingGrams: numberOrNull(serving), calories: numberOrNull(calories), protein: numberOrNull(protein),
    carbs: numberOrNull(carbs), fat: numberOrNull(fat),
    micros: Object.fromEntries(NUTRIENTS.map((n) => [n.key, numberOrNull(micro[n.key])]).filter(([, x]) => x !== null)),
  });

  function repaint() {
    const now = read();
    const problems = labelWarnings(now);
    clear(checks).append(...problems.map((p) => h('li', { text: p })));
    clear(compare);
    const ready = [now.calories, now.protein, now.carbs, now.fat].every((n) => n !== null) && now.servingGrams >= 1 && now.servingGrams <= 5000;
    if (ready) {
      const per100 = per100FromServing(now, now.servingGrams);
      compare.append(
        h('p', { class: 'field-hint', text: `Was, per 100 g: ${per100Text(food.per100)}` }),
        h('p', { class: 'macro-summary', text: `Label, per 100 g: ${per100Text(per100)}` }));
    }
    return problems;
  }
  for (const input of [serving, calories, protein, carbs, fat, ...Object.values(micro)]) {
    input.addEventListener('input', () => { acknowledged = false; error.textContent = ''; input.classList.remove('is-flagged'); repaint(); });
  }
  repaint();

  const form = h('form', {
    class: 'sheet-panel', novalidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      const now = read();
      const missing = [['serving size', now.servingGrams], ['calories', now.calories], ['protein', now.protein], ['carbs', now.carbs], ['fat', now.fat]].find(([, n]) => n === null);
      if (missing) { error.textContent = `Enter the ${missing[0]} (type 0 if the label says 0).`; return; }
      if (now.servingGrams < 1 || now.servingGrams > 5000) { error.textContent = 'The serving size must be between 1 g and 5000 g.'; return; }
      const problems = repaint();
      if (problems.length && !acknowledged) {
        acknowledged = true;
        error.textContent = 'Please look at the notes above. If the numbers are right as they are, press Save again.';
        return;
      }
      save.disabled = true;
      try {
        const { labels } = await api.saveLabel(food.id, { name: food.name, per100: per100FromServing(now, now.servingGrams) });
        useLabels(labels);
        emit('labels-changed');
        dialog.close();
        toast(`${food.name} updated from the label.`);
      } catch (err) {
        error.textContent = err.message;
      } finally {
        save.disabled = false;
      }
    },
  },
  h('p', { class: 'detail-title' }, h('strong', { text: food.name })),
  nothing ? h('p', { class: 'form-error', text: 'I could not read anything from that photo. Try a closer, sharper one, or type the numbers.' })
    : h('p', { class: 'hint', text: values ? 'Check every number against your label before saving. The reader can make mistakes.' : 'Type the numbers as they are on the label, for one serving.' }),
  photo && h('details', { class: 'micro-box', open: true }, h('summary', { text: 'Your photo' }), h('div', { class: 'label-photo' }, photo)),
  field('Serving size (g)', h('span', { class: 'with-unit' }, serving, h('span', { class: 'unit', text: 'g' })),
    [hintFor('servingGrams', v.servingGrams), v.servingText ? `The label says: ${v.servingText}${v.servingIsMl ? ' (millilitres are counted as grams)' : ''}` : null].filter(Boolean).join(' ') || 'The grams in brackets on the label, like 28 for "2 Tbsp (28g)".'),
  h('p', { class: 'hint', text: 'For one serving, as the label shows it:' }),
  h('div', { class: 'grid-4' },
    field('Calories', calories, hintFor('calories', v.calories)), field('Protein g', protein, hintFor('protein', v.protein)),
    field('Carbs g', carbs, hintFor('carbs', v.carbs)), field('Fat g', fat, hintFor('fat', v.fat))),
  h('details', { class: 'micro-box', open: Object.keys(v.micros).length > 0 },
    h('summary', { text: `Vitamins & minerals${Object.keys(v.micros).length ? ` · ${Object.keys(v.micros).length} read` : ' (optional)'}` }),
    h('p', { class: 'field-hint', text: 'Per serving, as on the label. Leave a box empty to keep what the app already has for this food.' }),
    h('div', { class: 'micro-inputs' }, NUTRIENTS.map((n) => field(`${n.label} (${n.unit})`, micro[n.key], flagged.has(n.key) ? 'Check this one.' : undefined)))),
  checks, compare, error,
  h('div', { class: 'row-buttons' }, save,
    h('button', { type: 'button', class: 'btn btn-ghost', text: 'Try another photo', onclick: () => renderPhoto(my, food) }),
    h('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel', onclick: () => dialog.close() })));

  body().append(form);
  dialog.scrollTop = 0;
}

/** Opens the dialog at step 1. */
function openLabel() {
  session += 1;
  renderPick(session);
  dialog.showModal();
}

/**
 * The Settings button. The first time (on this device, for this account) the warning is shown and has to be
 * confirmed; after that the dialog opens straight away.
 */
export async function startLabelUpdate() {
  const store = local.store;
  if (!store) return;
  if (!(await store.getMeta(ACK))) {
    if (!(await askWarning())) return;
    await store.setMeta(ACK, Date.now());
  }
  openLabel();
}

export function initLabel() {
  $('#label-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    session += 1;
    clear($('#label-body')); // the photo goes with it
    closeReader();
  });
}
