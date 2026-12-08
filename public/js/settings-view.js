import {
  ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES, rememberLook,
} from './appearance.js';
import { api } from './api.js';
import { ABOUT_NUMBERS } from './disclosure.js';
import { clear, h } from './dom.js';
import { kcal, toast } from './format.js';
import {
  CATEGORY_META, PRESETS, macrosFor, servingFor, useLabels,
} from './foods.js';
import { editOwnFood, startLabelUpdate, startOwnFoodLabel } from './label-view.js';
import { LOOKS, isLook, lookChoices } from './look-presets.js';
import { choiceForFood } from './model-choices.js';
import { myFoods, useMyFoods } from './my-foods.js';
import { NUTRIENTS } from './nutrients.js';
import { local } from './data/local.js';
import {
  defaultAmount, describeAmount, formatCount, optionText, presetPortions,
} from './portions.js';
import { DEFAULT_SETTINGS, emit, on, state } from './state.js';
import {
  canFullscreen, isInstalled, isTouchDevice, setFullscreen, wantsFullscreen,
} from './touch-lock.js';
import { openTransfer } from './transfer-view.js';

const $ = (selector) => document.querySelector(selector);

/** Applies the saved look to the page and the 3D plate. Called after sign-in and on every change. */
export function applySettings() {
  const s = state.settings;
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.accent = s.accent;
  root.dataset.bg = s.background;
  $('#view-home').classList.toggle('no-hints', !s.hints);
  state.scene?.setAppearance({ plate: s.plate, spin: s.spin });
  rememberLook({ theme: s.theme, accent: s.accent, background: s.background });
}

/* ------------------------------------------------------------------ saving */

let saveTimer = 0;
function setStatus(text) {
  $('#settings-status').textContent = text;
}

function scheduleSave() {
  setStatus('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await api.saveSettings(state.settings);
      setStatus('Saved');
    } catch (err) {
      setStatus('Not saved');
      toast(err.message, true);
    }
  }, 500);
}

function change(patch) {
  Object.assign(state.settings, patch);
  applySettings();
  emit('settings-changed', Object.keys(patch));
  scheduleSave();
}

/* ----------------------------------------------------------------- widgets */

function section(title, description, ...children) {
  return h('section', { class: 'card' },
    h('h2', { class: 'card-title', text: title }),
    description && h('p', { class: 'card-desc', text: description }),
    ...children);
}

/** A row of buttons, one pressed. `group.setValue(id)` moves the pressed one (a quick look changes several rows at once). */
function segmented(label, options, value, onPick) {
  const group = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  group.setValue = (next) => {
    for (const b of group.children) b.setAttribute('aria-pressed', String(b.dataset.id === String(next)));
  };
  for (const opt of options) {
    const button = h('button', { type: 'button', class: 'seg', text: opt.label, 'data-id': String(opt.id), 'aria-pressed': String(opt.id === value) });
    button.addEventListener('click', () => {
      group.setValue(opt.id);
      onPick(opt.id);
    });
    group.append(button);
  }
  return group;
}

function swatches(label, options, value, onPick, paint) {
  const wrap = h('div', { class: 'swatches', role: 'group', 'aria-label': label });
  wrap.setValue = (next) => {
    for (const b of wrap.children) b.setAttribute('aria-pressed', String(b.dataset.id === String(next)));
  };
  for (const opt of options) {
    const button = h('button', { type: 'button', class: 'swatch', 'data-id': String(opt.id), 'aria-pressed': String(opt.id === value), 'aria-label': opt.label, title: opt.label,
      onclick: () => {
        wrap.setValue(opt.id);
        onPick(opt.id);
      } },
    h('span', { class: 'swatch-chip' }), h('span', { class: 'swatch-label', text: opt.label }));
    paint(button.firstChild, opt);
    wrap.append(button);
  }
  return wrap;
}

/** The quick looks: tap one to set theme, accent, background and plate together. `sync()` marks the one in use. */
function quickLooks(onPick) {
  const wrap = h('div', { class: 'presets', role: 'group', 'aria-label': 'Quick looks' });
  for (const look of LOOKS) {
    const dot = h('i');
    dot.style.setProperty('--a', PLATE_STYLES[look.plate].rim);
    dot.style.setProperty('--b', PLATE_STYLES[look.plate].plate);
    const button = h('button', { type: 'button', class: 'preset', 'data-look': look.name, 'aria-pressed': 'false' }, dot, look.name);
    button.addEventListener('click', () => onPick(look));
    wrap.append(button);
  }
  wrap.sync = () => {
    LOOKS.forEach((look, i) => wrap.children[i].setAttribute('aria-pressed', String(isLook(look, state.settings))));
  };
  wrap.sync();
  return wrap;
}

function toggle(label, hint, checked, onChange) {
  const input = h('input', { type: 'checkbox', class: 'switch', checked, onchange: () => onChange(input.checked) });
  return h('label', { class: 'toggle-row' },
    h('span', { class: 'toggle-text' }, h('span', { class: 'toggle-label', text: label }), hint && h('span', { class: 'field-hint', text: hint })),
    input);
}

/* ------------------------------------------------------------------- build */

function lookPreview() {
  const preview = h('div', { class: 'look-preview', 'aria-hidden': 'true' },
    h('div', { class: 'look-plate' }, h('span', { class: 'look-food a' }), h('span', { class: 'look-food b' }), h('span', { class: 'look-food c' })));
  const paint = () => {
    const style = PLATE_STYLES[state.settings.plate] ?? PLATE_STYLES.classic;
    preview.firstChild.style.setProperty('--plate', style.plate);
    preview.firstChild.style.setProperty('--rim', style.rim);
  };
  paint();
  preview.repaint = paint;
  return preview;
}

/**
 * Phones and tablets only: how to get the browser's address bar out of the way. A browser lets a page ask for
 * full screen (Android does; iPhone does not), and an app added to the home screen has no address bar at all.
 */
function browserBarRow() {
  if (!isTouchDevice() || isInstalled()) return null;
  if (canFullscreen()) {
    return toggle('Full screen', 'Hides the browser’s address bar while you use MacroPlate. It starts with your first tap each visit.',
      wantsFullscreen(), setFullscreen);
  }
  return h('p', { class: 'field-hint', text: 'To hide the browser’s address bar, tap Share, then Add to Home Screen. MacroPlate then opens full screen, like an app.' });
}

function servingRows() {
  const list = h('div', { class: 'serving-list' });
  const rows = [];
  for (const preset of PRESETS) {
    const unit = presetPortions(preset)[0]; // the unit people use for this food: slices, cups, oz...
    const input = h('input', {
      class: 'input serving-input', type: 'number', inputmode: 'decimal', min: '0', step: String(unit.step),
      'aria-label': `Default serving of ${preset.name} in ${optionText(unit, 2)}`,
    });
    const unitText = h('span', { class: 'unit' });
    const info = h('span', { class: 'serving-kcal' });
    const usualAmount = defaultAmount(preset, null);
    const usual = describeAmount(usualAmount.option, usualAmount.count) ?? `${preset.serving} g`;
    const reset = h('button', { type: 'button', class: 'btn-link', text: 'Reset', 'aria-label': `Reset ${preset.name} to ${usual}` });
    const row = h('div', { class: 'serving-row' },
      h('span', { class: 'dot', style: { '--dot': preset.color ?? CATEGORY_META[preset.category].color } }),
      h('span', { class: 'serving-name', text: preset.name }),
      info, input, unitText, reset);

    // 142 g of chicken is 5 oz (not 5.01): a count within a gram of a whole step is shown as that step.
    const countFor = (grams) => {
      const exact = grams / unit.grams;
      const tidy = Math.round(exact / unit.step) * unit.step;
      return Math.abs(exact - tidy) * unit.grams <= 1 ? tidy : Math.round(exact * 100) / 100;
    };
    const paint = () => {
      const grams = servingFor(preset, state.settings);
      const count = countFor(grams);
      input.value = formatCount(count);
      unitText.textContent = optionText(unit, count);
      info.textContent = `${grams} g · ${kcal(macrosFor(preset.per100, grams).calories)}`;
      reset.hidden = grams === preset.serving;
    };
    const commit = (grams) => {
      const servings = { ...state.settings.servings };
      if (grams === preset.serving) delete servings[preset.id];
      else servings[preset.id] = grams;
      change({ servings });
      paint();
    };
    input.addEventListener('change', () => {
      const grams = Math.round(Number(input.value) * unit.grams);
      if (!Number.isFinite(grams) || grams < 1 || grams > 5000) { paint(); toast('Enter a serving between 1 g and 5000 g.', true); return; }
      commit(grams);
    });
    reset.addEventListener('click', () => commit(preset.serving));
    paint();
    rows.push({ preset, row, paint });
    list.append(row);
  }
  list.repaintAll = () => rows.forEach((r) => r.paint());
  list.filter = (q) => rows.forEach((r) => { r.row.hidden = Boolean(q) && !r.preset.name.toLowerCase().includes(q); });
  return list;
}
let repaintData = null; // refreshes the "Your data" card if it is on screen
on('backup-made', () => repaintData?.());
on('data-imported', () => repaintData?.());

/**
 * "Your data": where it lives (this device only), how much there is, when it was last backed up,
 * how to move it to another device, and how to erase it from this one.
 */
function dataCard() {
  const stats = h('p', { class: 'data-stats' });
  const warning = h('p', { class: 'form-error', hidden: true });
  const persistRow = h('div', { class: 'row-buttons', hidden: true });
  const persistNote = h('p', { class: 'field-hint' });

  async function paint() {
    const store = local.store;
    if (!store) return;
    const counts = await store.counts();
    const last = await store.getMeta('lastBackupAt');
    const foods = `${counts.foods} food ${counts.foods === 1 ? 'entry' : 'entries'}`;
    const meals = `${counts.meals} planned ${counts.meals === 1 ? 'meal' : 'meals'}`;
    const when = last ? `Last backup: ${new Date(last).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })}.` : 'No backup yet.';
    stats.textContent = `On this device: ${foods}, ${meals}. ${when}`;

    warning.hidden = store.persistent;
    warning.textContent = store.persistent ? '' : 'This browser is not letting MacroPlate save anything (private browsing?). What you add will disappear when you close this tab.';

    const supported = Boolean(navigator.storage?.persisted);
    const kept = supported ? await navigator.storage.persisted() : false;
    persistRow.hidden = !supported || kept;
    persistNote.textContent = kept ? 'Your browser has agreed to keep this data unless you clear it yourself.' : '';
  }
  paint();
  repaintData = paint;

  const keep = h('button', {
    type: 'button', class: 'btn btn-ghost', text: 'Ask the browser to keep my data',
    onclick: async () => {
      try {
        const granted = await navigator.storage.persist();
        toast(granted ? 'Your browser will keep this data.' : 'The browser did not agree. Back up regularly instead.', !granted);
      } catch { toast('This browser cannot do that. Back up regularly instead.', true); }
      paint();
    },
  });
  persistRow.append(keep);

  const erase = h('button', {
    type: 'button', class: 'btn btn-ghost danger', text: 'Erase data on this device',
    onclick: () => {
      if (!window.confirm('Erase every meal, plan and setting stored on this device? This cannot be undone, and there is no copy online. Make a backup first if you want to keep them.')) return;
      emit('data-erase');
    },
  });

  return section('Your data',
    'Your meals, plans, settings and name are stored only on this device. The server keeps just your email and password, both encrypted, so you can sign in.',
    stats, warning,
    h('div', { class: 'row-buttons' },
      h('button', { type: 'button', class: 'btn btn-secondary', text: 'Send to another device…', onclick: () => openTransfer('send') }),
      h('button', { type: 'button', class: 'btn btn-secondary', text: 'Receive from another device…', onclick: () => openTransfer('receive') })),
    h('p', { class: 'field-hint', text: 'To use MacroPlate on a second device, sign in there, then send your data from this one. The file is encrypted, and MacroPlate never uploads it: you move it yourself (AirDrop, USB, e-mail to yourself, a cloud drive).' }),
    persistRow, persistNote,
    h('p', { class: 'field-hint', text: 'Back up now and then. If you clear this browser\'s data or uninstall the app, your meals cannot be recovered, because there is no copy online.' }),
    erase);
}

let repaintMine = null; // refreshes the "Your foods" card if it is on screen
on('my-foods-changed', () => repaintMine?.());

/**
 * "Your foods": the foods this person added with "Custom food…" and kept (on this device only). Each can be updated
 * from a photo of its label (the same reader as "Nutrition labels", label-view.js), edited, or deleted.
 */
function myFoodsCard() {
  const list = h('div', { class: 'mine-list' });
  const empty = h('p', { class: 'field-hint', text: 'Nothing here yet. When you add a food with “Custom food…”, it is kept here.' });

  function paint() {
    const foods = myFoods();
    empty.hidden = foods.length > 0;
    clear(list);
    for (const food of foods) {
      const vitamins = Object.keys(food.per100.micros ?? {}).length;
      const sub = [
        choiceForFood(food).name, `${food.serving} g`, kcal(macrosFor(food.per100, food.serving).calories),
        vitamins ? `${vitamins} of ${NUTRIENTS.length} vitamins & minerals` : null, food.labelAt ? 'numbers from a label' : null,
      ].filter(Boolean).join(' · ');
      const scan = h('button', {
        type: 'button', class: 'btn btn-secondary mine-btn', text: 'Label photo', 'aria-label': `Update ${food.name} from a photo of its label`,
        onclick: () => startOwnFoodLabel(food),
      });
      const edit = h('button', {
        type: 'button', class: 'btn btn-ghost mine-btn', text: 'Edit', 'aria-label': `Edit ${food.name}`, onclick: () => editOwnFood(food),
      });
      const remove = h('button', {
        type: 'button', class: 'btn btn-ghost danger mine-btn', text: 'Delete', 'aria-label': `Delete ${food.name}`,
        onclick: async () => {
          if (!window.confirm(`Delete ${food.name} from Your foods? Meals you already logged keep it. This cannot be undone.`)) return;
          try {
            useMyFoods((await api.removeCustomFood(food.id)).foods);
            emit('my-foods-changed');
            toast(`${food.name} deleted.`);
          } catch (err) { toast(err.message, true); }
        },
      });
      list.append(h('div', { class: 'mine-row' },
        h('span', { class: 'dot', style: { '--dot': food.color ?? CATEGORY_META[food.category].color } }),
        h('div', { class: 'mine-main' }, h('strong', { class: 'mine-name', text: food.name }), h('span', { class: 'mine-sub', text: sub })),
        h('div', { class: 'mine-actions' }, scan, edit, remove)));
    }
  }
  paint();
  repaintMine = paint;

  return section('Your foods',
    'Foods you add yourself with “Custom food…” are kept here, on this device only, so you can pick them again with one tap. Update any of them from a photo of its label, including its vitamins and minerals, or edit its numbers, look and amount.',
    empty, list,
    h('p', { class: 'field-hint', text: 'The picture is read on this device and is never uploaded. You check and fix every number before it is saved. Meals you already logged keep the numbers they had.' }));
}

let repaintLabels = null; // refreshes the "Nutrition labels" card if it is on screen
let repaintServings = null; // and the serving rows, whose calories come from the food's numbers
on('labels-changed', () => { repaintLabels?.(); repaintServings?.(); });

/**
 * "Nutrition labels": update a food's numbers from a photo of its label (label-view.js does the work),
 * and the list of foods that were updated that way, each with a button to put the app's own numbers back.
 */
function labelsCard() {
  const list = h('div', { class: 'label-list' });
  const empty = h('p', { class: 'field-hint', text: 'No foods updated from a label yet.' });

  async function paint() {
    let labels = {};
    try { labels = (await api.labels()).labels; } catch { /* shown as empty */ }
    const entries = Object.entries(labels).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    empty.hidden = entries.length > 0;
    clear(list);
    for (const [id, entry] of entries) {
      const restore = h('button', { type: 'button', class: 'btn-link', text: 'Restore', 'aria-label': `Restore the app’s own numbers for ${entry.name}` });
      restore.addEventListener('click', async () => {
        if (!window.confirm(`Put the app’s own numbers back for ${entry.name}? The numbers from the label are removed. Meals you already logged keep the numbers they had.`)) return;
        try {
          useLabels((await api.removeLabel(id)).labels);
          emit('labels-changed');
          toast(`${entry.name} is back to the app’s own numbers.`);
        } catch (err) { toast(err.message, true); }
      });
      list.append(h('div', { class: 'label-row' },
        h('span', { class: 'label-name', text: entry.name }),
        h('span', { class: 'label-kcal', text: `${kcal(entry.per100.calories)} per 100 g` }),
        restore));
    }
  }
  paint();
  repaintLabels = paint;

  return section('Nutrition labels',
    'Take a picture of a food’s nutrition label and its numbers replace the ones MacroPlate has. Useful for foods without vitamins listed, like hummus, or whenever your package says something different.',
    h('div', { class: 'row-buttons' },
      h('button', { type: 'button', class: 'btn btn-secondary', text: 'Update a food from its label…', onclick: () => startLabelUpdate() })),
    empty, list,
    h('p', { class: 'field-hint', text: 'The picture is read on this device and is never uploaded. You check and fix every number before it is saved. Meals you already logged keep the numbers they had.' }));
}

/** "About the numbers": every food number is an estimate, and where each kind comes from. */
function aboutNumbersCard() {
  return section('About the numbers', 'Every nutrition number in MacroPlate is an estimate.',
    h('ul', { class: 'warn-list about-numbers' },
      ABOUT_NUMBERS.map((item) => h('li', {}, h('strong', { text: `${item.lead} ` }), item.text))));
}

export function renderSettings() {
  const s = state.settings;
  const body = clear($('#settings-body'));
  const preview = lookPreview();
  const servings = servingRows();
  repaintServings = servings.repaintAll;

  const limit = h('input', {
    class: 'input', type: 'number', inputmode: 'numeric', min: '500', max: '10000', step: '50', value: s.calorieLimit,
    'aria-label': 'Daily calorie limit',
  });
  limit.addEventListener('change', () => {
    const n = Math.round(Number(limit.value));
    if (!Number.isFinite(n) || n < 500 || n > 10000) { limit.value = String(state.settings.calorieLimit); toast('Pick a limit between 500 and 10,000 kcal.', true); return; }
    limit.value = String(n);
    change({ calorieLimit: n });
  });

  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search foods…', autocomplete: 'off', 'aria-label': 'Search foods' });
  search.addEventListener('input', () => servings.filter(search.value.trim().toLowerCase()));

  // Any change of look (one choice, or a whole quick look) leaves the previews and the pressed buttons agreeing.
  const quick = quickLooks((look) => {
    change(lookChoices(look));
    themeRow.setValue(state.settings.theme);
    accentRow.setValue(state.settings.accent);
    plateRow.setValue(state.settings.plate);
    backgroundRow.setValue(state.settings.background);
    preview.repaint();
    quick.sync();
  });
  const pick = (patch) => { change(patch); preview.repaint(); quick.sync(); };
  const themeRow = segmented('Theme', THEMES, s.theme, (theme) => pick({ theme }));
  const accentRow = swatches('Accent color', ACCENTS, s.accent, (accent) => pick({ accent }),
    (chip, opt) => { chip.dataset.accent = opt.id; });
  const plateRow = swatches('Plate style', Object.entries(PLATE_STYLES).map(([id, v]) => ({ id, label: v.label })), s.plate,
    (plate) => pick({ plate }),
    (chip, opt) => {
      chip.classList.add('plate-chip');
      chip.style.setProperty('--plate', PLATE_STYLES[opt.id].plate);
      chip.style.setProperty('--rim', PLATE_STYLES[opt.id].rim);
    });
  const backgroundRow = swatches('Background', BACKGROUNDS, s.background, (background) => pick({ background }),
    (chip, opt) => { chip.classList.add('bg-chip'); chip.dataset.bg = opt.id; });

  body.append(
    section('Home screen', 'How the plate and the app look.',
      preview,
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Quick looks' }), quick),
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Theme' }), themeRow),
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Accent color' }), accentRow),
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Plate' }), plateRow),
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Background' }), backgroundRow),
      toggle('Spin the plate slowly', 'The plate turns by itself on the home screen.', s.spin, (spin) => change({ spin })),
      toggle('Show arrow buttons', 'Buttons around the plate for each screen. The arrow keys and swipes always work.', s.hints, (hints) => change({ hints }))),

    section('Daily calorie limit', 'Used for the rings on the calendar and the plate totals.',
      h('label', { class: 'field limit-field' }, h('span', { class: 'field-label', text: 'Calories per day' }),
        h('span', { class: 'with-unit' }, limit, h('span', { class: 'unit', text: 'kcal' })))),

    section('Default serving sizes', 'How much is filled in when you add a food to your plate or to a planned meal, in the unit people use for it (slices, cups, ounces...). You can still change the amount each time.',
      search, servings,
      h('button', {
        type: 'button', class: 'btn btn-ghost', text: 'Reset all servings',
        onclick: () => { change({ servings: {} }); servings.repaintAll(); },
      })),

    section('Navigation', 'Arrow keys move between screens; on a phone, swipe the same way.',
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Swiping' }),
        segmented('Swipe direction', [{ id: 'drag', label: 'Drag the page' }, { id: 'keys', label: 'Match arrow keys' }], s.swipeMode, (swipeMode) => change({ swipeMode })),
        h('p', { class: 'field-hint', text: 'Drag the page: swipe left to reach the Calendar and swipe up for the plate totals, like pulling the page along. Match arrow keys: swipe the way the arrow points (swipe left = left arrow = Settings).' })),
      h('div', { class: 'setting' }, h('span', { class: 'field-label', text: 'Calendar week starts on' }),
        segmented('Week start', [{ id: 0, label: 'Sunday' }, { id: 1, label: 'Monday' }], s.weekStart, (weekStart) => change({ weekStart }))),
      browserBarRow()),

    myFoodsCard(),

    labelsCard(),

    aboutNumbersCard(),

    dataCard(),

    section('Account', state.user?.displayName ? `Signed in as ${state.user.displayName}.` : 'You are signed in.',
      h('div', { class: 'row-buttons' },
        h('button', { type: 'button', class: 'btn btn-ghost', text: 'Sign out', onclick: () => emit('sign-out') }),
        h('button', {
          type: 'button', class: 'btn btn-ghost danger', text: 'Reset all settings',
          onclick: () => {
            if (!window.confirm('Reset the look, calorie limit, serving sizes and navigation options to their defaults?')) return;
            Object.assign(state.settings, structuredClone(DEFAULT_SETTINGS));
            applySettings();
            emit('settings-changed', Object.keys(DEFAULT_SETTINGS));
            scheduleSave();
            renderSettings();
          },
        }))));
}
