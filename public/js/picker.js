import { createAmount } from './amount.js';
import { api } from './api.js';
import { CHAINS, chainByName } from './chains.js';
import { ESTIMATE_SHORT } from './disclosure.js';
import { clear, h } from './dom.js';
import { CATEGORY_META, PRESETS, macrosFor, withLabelNumbers } from './foods.js';
import { DEFAULT_LOOK, lookFields } from './model-choices.js';
import { createLookButton } from './model-dialog.js';
import { myFoods, useMyFoods } from './my-foods.js';
import { NUTRIENTS, NUTRIENT_KEYS } from './nutrients.js';
import {
  GRAM_OPTION, defaultAmount, fitPortion, genericPortions, lookupPortions, presetPortions,
} from './portions.js';
import { emit, state } from './state.js';
import { chip, field, numberInput } from './ui.js';

// The food chooser used by the add/plan sheet and the voice review screen.
// Two sources: everyday foods (built in, instant) and restaurants / menu items (looked up).

// Quick-pick chains: the long-established ones USDA publishes menu items for (checked directly for
// McDonald's, Subway and Taco Bell). Newer chains (Chick-fil-A, Chipotle, Starbucks...) only appear
// in USDA as packaged products, so they are not offered here, though typing a name still searches.
const CHIP_IDS = ['mcdonalds', 'burgerking', 'wendys', 'tacobell', 'kfc', 'subway', 'pizzahut', 'dominos', 'dunkin', 'arbys', 'dairyqueen', 'littlecaesars'];
const POPULAR_CHAINS = CHIP_IDS.map((id) => CHAINS.find((c) => c.id === id)).filter(Boolean);
const SOURCE_NOTE = `Menu data: USDA FoodData Central, looked up through MacroPlate's server. ${ESTIMATE_SHORT} Restaurant entries are older (around 2018) and not every chain is included, so check the restaurant's own nutrition page for exact numbers.`;

/** One line saying whether a food comes with vitamins and minerals. */
const microNote = (m, labeled = false) => {
  const n = Object.keys(m.micros ?? {}).length;
  const base = n ? `Vitamins & minerals: ${n} of ${NUTRIENTS.length} listed` : 'No vitamin or mineral data listed for this food';
  return labeled ? `${base}. Numbers from a nutrition label you scanned.` : base;
};

const kcalLabel = (item) => (item.serving
  ? `${Math.round((item.per100.calories * item.serving.grams) / 100)} kcal / serving`
  : `${Math.round(item.per100.calories)} kcal / 100 g`);

export function createPicker() {
  let source = 'foods';   // 'foods' | 'restaurants'
  let selected = null;    // { kind: 'preset', preset } | { kind: 'mine', food } | { kind: 'custom' } | { kind: 'lookup', item }
  let read = null;        // returns the current food entry from the detail inputs
  let lastCustom = null;  // the "Custom food" that get() last handed over, kept in "Your foods" once it has been added
  let chain = null;       // restaurant filter
  let searchToken = 0;
  let debounce = 0;

  /* ---------------------------------------------------------------- foods */
  const foodsSearch = h('input', {
    class: 'input', type: 'search', placeholder: 'Search foods…', autocomplete: 'off', 'aria-label': 'Search foods',
  });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Foods' });
  // The foods this person added themselves and kept come first (Settings > Your foods lists them).
  const mineHeading = h('p', { class: 'picker-heading', text: 'Your foods', hidden: true });
  const mineChips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Your foods', hidden: true });
  const everydayHeading = h('p', { class: 'picker-heading', text: 'Everyday foods', hidden: true });
  const foodsPane = h('div', { class: 'picker-pane' }, foodsSearch, mineHeading, mineChips, everydayHeading, chips);

  function renderChips() {
    const q = foodsSearch.value.trim().toLowerCase();
    const mine = myFoods().filter((f) => !q || f.name.toLowerCase().includes(q));
    clear(mineChips);
    for (const food of mine) {
      mineChips.append(chip(food.name, food.color ?? CATEGORY_META[food.category].color,
        selected?.food?.id === food.id, () => choose({ kind: 'mine', food })));
    }
    for (const el of [mineHeading, mineChips, everydayHeading]) el.hidden = mine.length === 0;
    clear(chips);
    for (const preset of PRESETS) {
      if (q && !preset.name.toLowerCase().includes(q)) continue;
      chips.append(chip(preset.name, preset.color ?? CATEGORY_META[preset.category].color,
        selected?.preset === preset, () => choose({ kind: 'preset', preset })));
    }
    chips.append(chip('Custom food…', null, selected?.kind === 'custom', () => choose({ kind: 'custom' })));
  }

  /* ---------------------------------------------------------- restaurants */
  const chainChips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Restaurants' });
  const menuSearch = h('input', {
    class: 'input', type: 'search', placeholder: 'Menu item, e.g. Big Mac', autocomplete: 'off', 'aria-label': 'Search menu items',
  });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  const restaurantsPane = h('div', { class: 'picker-pane', hidden: true }, chainChips, menuSearch, results,
    h('p', { class: 'fineprint-left', text: SOURCE_NOTE }));

  function renderChainChips() {
    clear(chainChips);
    for (const c of POPULAR_CHAINS) {
      chainChips.append(chip(c.name, null, chain?.id === c.id, () => {
        chain = chain?.id === c.id ? null : c;
        renderChainChips();
        runSearch();
      }));
    }
  }

  const showStatus = (text) => clear(results).append(h('p', { class: 'hint', text }));

  function renderResults(list) {
    clear(results);
    if (!list.length) {
      showStatus(chain
        ? `No ${chain.name} menu items found in the USDA data. Try other words, or use "Custom food" with the numbers from ${chain.name}'s own nutrition page.`
        : 'No matches. Try other words.');
      return;
    }
    for (const item of list.map(withLabelNumbers)) {
      results.append(h('button', {
        type: 'button', class: 'result', 'aria-pressed': String(selected?.item?.id === item.id), 'data-id': item.id,
        onclick: () => choose({ kind: 'lookup', item }),
      },
      h('span', { class: 'result-main' }, h('strong', { text: item.name }), h('span', { class: 'result-sub', text: item.brand ?? 'Everyday food' })),
      h('span', { class: 'result-kcal', text: kcalLabel(item) })));
    }
  }

  async function runSearch() {
    clearTimeout(debounce);
    const q = menuSearch.value.trim();
    if (!q && !chain) { showStatus('Pick a restaurant, or type a menu item.'); return; }
    if (q && q.length < 2) return;
    const token = ++searchToken;
    showStatus('Searching…');
    try {
      const { results: list } = await api.lookup(q || chain.name, chain?.name);
      if (token === searchToken) renderResults(list);
    } catch (err) {
      if (token === searchToken) showStatus(err.message);
    }
  }
  menuSearch.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(runSearch, 350); });

  /* --------------------------------------------------------------- detail */
  const detail = h('div', { class: 'detail' });

  function renderDetail() {
    clear(detail);
    read = null;
    if (!selected) {
      detail.append(h('p', { class: 'hint', text: source === 'foods' ? 'Pick a food above, or add your own.' : 'Pick a menu item above.' }));
      return;
    }
    if (selected.kind === 'preset') presetDetail(selected.preset);
    else if (selected.kind === 'mine') mineDetail(selected.food);
    else if (selected.kind === 'custom') customDetail();
    else lookupDetail(selected.item);
  }

  function presetDetail(p) {
    const start = defaultAmount(p, state.settings);
    const summary = h('p', { class: 'macro-summary' });
    const note = h('p', { class: 'field-hint' });
    const amount = createAmount({
      options: presetPortions(p), option: start.option, count: start.count,
      onChange: () => update(),
    });
    function update() {
      const m = macrosFor(p.per100, amount.grams());
      summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g (${Math.round(amount.grams())} g)`;
      note.textContent = microNote(m, p.labeled);
    }
    update();
    // (detail.append is the browser's own, which would print a null as the word "null")
    detail.append(
      h('p', { class: 'detail-title' }, h('strong', { text: p.name })),
      amount.el,
      ...(state.settings?.servings?.[p.id] ? [h('p', { class: 'field-hint', text: 'Starts at your own default serving (change it in Settings).' })] : []),
      summary, note);
    read = () => {
      const grams = Math.round(amount.grams() * 10) / 10;
      return {
        name: p.name, category: p.category, color: p.color ?? null, variant: p.variant ?? null,
        grams, ...(amount.portion() ? { portion: amount.portion() } : {}), ...macrosFor(p.per100, grams),
      };
    };
  }

  /** A food this person added and kept: like an everyday food, it starts at the amount they typed for it. */
  function mineDetail(food) {
    const portions = genericPortions(food.category === 'drink' ? 'drink' : 'other');
    const start = fitPortion(portions, food.serving);
    const summary = h('p', { class: 'macro-summary' });
    const note = h('p', { class: 'field-hint' });
    const amount = createAmount({ options: portions, option: start.option, count: start.count, onChange: () => update() });
    function update() {
      const m = macrosFor(food.per100, amount.grams());
      summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g (${Math.round(amount.grams())} g)`;
      note.textContent = microNote(m, Boolean(food.labelAt));
    }
    update();
    detail.append(
      h('p', { class: 'detail-title' }, h('strong', { text: food.name }), h('span', { class: 'result-sub', text: ' · Your food' })),
      amount.el, summary, note,
      h('p', { class: 'field-hint', text: 'Change its numbers, look or amount in Settings, under Your foods.' }));
    read = () => {
      const grams = Math.round(amount.grams() * 10) / 10;
      return {
        name: food.name, category: food.category, color: food.color, variant: food.variant,
        grams, ...(amount.portion() ? { portion: amount.portion() } : {}), ...macrosFor(food.per100, grams),
      };
    };
  }

  function customDetail() {
    const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'e.g. Grandma’s lasagna' });
    // Grams to start with (a label gives grams), or ounces / fluid ounces if that is what you measured.
    const amount = createAmount({ options: genericPortions('other'), option: GRAM_OPTION, count: '' });

    // "Looks like": which of the app's 3D models draws this food on the plate. A pop-up turns through all of them.
    const lookButton = createLookButton(DEFAULT_LOOK, (picked) => {
      amount.setOptions(genericPortions(picked.category === 'drink' ? 'drink' : 'other'), { keepGrams: true });
    });
    const calories = numberInput('', { placeholder: '0' });
    const protein = numberInput('', { placeholder: '0' });
    const carbs = numberInput('', { placeholder: '0' });
    const fat = numberInput('', { placeholder: '0' });
    // Vitamins and minerals are optional: leave a box empty if the label does not say.
    const microInputs = Object.fromEntries(NUTRIENTS.map((n) => [n.key, numberInput('', { placeholder: '—', 'aria-label': `${n.label} (${n.unit})` })]));
    detail.append(
      field('Name', name),
      h('div', { class: 'field' },
        h('span', { class: 'field-label', text: 'Looks like' }),
        lookButton.el,
        h('span', { class: 'field-hint', text: 'Pick one of the app’s 3D models to draw this food with.' })),
      amount.el,
      h('p', { class: 'hint', text: 'Totals for the amount you ate:' }),
      h('div', { class: 'grid-4' }, field('Calories', calories), field('Protein g', protein), field('Carbs g', carbs), field('Fat g', fat)),
      h('details', { class: 'micro-box' },
        h('summary', { text: 'Vitamins & minerals (optional)' }),
        h('p', { class: 'field-hint', text: 'Copy these from the nutrition label, for the amount you ate. Leave a box empty if the label does not list it: empty means unknown, not zero.' }),
        h('div', { class: 'micro-inputs' }, NUTRIENTS.map((n) => field(`${n.label} (${n.unit})`, microInputs[n.key])))),
    );
    read = () => {
      const micros = {};
      for (const key of NUTRIENT_KEYS) if (microInputs[key].value.trim() !== '') micros[key] = Number(microInputs[key].value);
      return {
        name: name.value.trim(), ...lookFields(lookButton.look),
        grams: Math.round(amount.grams() * 10) / 10, ...(amount.portion() ? { portion: amount.portion() } : {}),
        calories: Number(calories.value || 0),
        protein: Number(protein.value || 0), carbs: Number(carbs.value || 0), fat: Number(fat.value || 0),
        ...(Object.keys(micros).length ? { micros } : {}),
      };
    };
  }

  /** A looked-up item: "how many" x "which portion", where portions come with the data or from a second request. */
  function lookupDetail(item) {
    let portions = item.serving ? [{ label: item.serving.label, grams: item.serving.grams }] : [];
    const summary = h('p', { class: 'macro-summary' });
    const note = h('p', { class: 'field-hint' });
    const status = h('p', { class: 'hint' });

    // Starts on the item's own serving ("1 sandwich"), or on 100 g until its servings are known.
    const startOptions = () => lookupPortions(portions, item.category);
    const startAmount = (list) => (list[0].key === 'g' || !portions.length
      ? { option: GRAM_OPTION, count: 100 }
      : { option: list[0], count: 1 });
    const first = startOptions();
    const amount = createAmount({ options: first, ...startAmount(first), onChange: () => update() });
    function update() {
      const g = amount.grams();
      const m = macrosFor(item.per100, g);
      summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g (${Math.round(g)} g)`;
      note.textContent = microNote(m, item.labeled);
    }

    detail.append(
      h('p', { class: 'detail-title' }, h('strong', { text: item.name }), item.brand ? h('span', { class: 'result-sub', text: ` · ${item.brand}` }) : null),
      amount.el, summary, note, status);
    update();

    if (!portions.length) {
      status.textContent = 'Looking up serving sizes…';
      api.portions(item.fdcId).then(({ portions: found }) => {
        if (selected?.item !== item) return; // the user moved on
        portions = found;
        status.textContent = found.length ? '' : 'No serving sizes on file: pick ounces or grams.';
        const list = startOptions();
        // Do not overwrite what the person already typed.
        if (amount.touched) amount.setOptions(list);
        else amount.setOptions(list, startAmount(list));
      }).catch(() => {
        if (selected?.item === item) status.textContent = 'Could not load serving sizes: pick ounces or grams.';
      });
    }

    read = () => {
      const grams = Math.round(amount.grams() * 10) / 10;
      return {
        name: [item.brand, item.name].filter(Boolean).join(' ').slice(0, 80),
        category: item.category, color: item.color ?? null, variant: item.variant ?? null,
        grams, ...(amount.portion() ? { portion: amount.portion() } : {}), ...macrosFor(item.per100, grams),
      };
    };
  }

  function choose(next) {
    selected = next;
    if (source === 'foods') renderChips();
    renderDetail();
    // move the highlight to the chosen result without searching again
    for (const btn of results.querySelectorAll('.result')) btn.setAttribute('aria-pressed', String(btn.dataset.id === selected?.item?.id));
  }

  /* ---------------------------------------------------------------- switch */
  const foodsTab = h('button', { type: 'button', class: 'seg', text: 'Everyday foods', 'aria-pressed': 'true' });
  const restaurantsTab = h('button', { type: 'button', class: 'seg', text: 'Restaurants', 'aria-pressed': 'false' });
  const switcher = h('div', { class: 'segmented picker-switch', role: 'group', 'aria-label': 'Where to look' }, foodsTab, restaurantsTab);

  function setSource(next) {
    source = next;
    selected = null;
    foodsTab.setAttribute('aria-pressed', String(next === 'foods'));
    restaurantsTab.setAttribute('aria-pressed', String(next === 'restaurants'));
    foodsPane.hidden = next !== 'foods';
    restaurantsPane.hidden = next !== 'restaurants';
    if (next === 'restaurants' && !results.childElementCount) showStatus('Pick a restaurant, or type a menu item.');
    renderDetail();
  }
  foodsTab.addEventListener('click', () => setSource('foods'));
  restaurantsTab.addEventListener('click', () => setSource('restaurants'));

  foodsSearch.addEventListener('input', renderChips);
  const root = h('div', { class: 'picker' }, switcher, foodsPane, restaurantsPane, detail);
  renderChips();
  renderChainChips();
  renderDetail();

  return {
    el: root,
    /** The chosen food with its amount, or throws an Error with a message for the user. */
    get() {
      if (!selected) throw new Error('Pick a food first.');
      const food = read();
      if (!food.name) throw new Error('Give your food a name.');
      if (!(food.grams >= 1)) throw new Error('Enter how much you ate.');
      lastCustom = selected.kind === 'custom' ? food : null;
      return food;
    },
    /**
     * Keeps the "Custom food" that get() just handed over in "Your foods" (on this device), so it can be picked again.
     * Call it once the food has been added. Returns a short sentence to show ("Saved to Your foods."), or '' when the
     * food was not a custom one. It never throws: a food that cannot be kept (impossible numbers, a full list) is
     * still added, and the sentence says why it was not saved.
     */
    async remember() {
      const food = lastCustom;
      lastCustom = null;
      if (!food) return '';
      try {
        const { foods, created } = await api.rememberCustomFood(food);
        useMyFoods(foods);
        emit('my-foods-changed');
        if (source === 'foods') renderChips(); // (a plan keeps this chooser open for the next food)
        return created ? 'Saved to Your foods.' : 'Updated in Your foods.';
      } catch (err) {
        return `Not saved to Your foods: ${err.message}`;
      }
    },
    reset() {
      foodsSearch.value = '';
      menuSearch.value = '';
      chain = null;
      renderChainChips();
      setSource('foods');
      renderChips();
    },
    /** Start with a search already filled in (used by the voice review screen). */
    prefill({ text = '', brand = null } = {}) {
      const found = brand ? chainByName(brand) : null;
      if (found || brand) {
        chain = found;
        menuSearch.value = text;
        renderChainChips();
        setSource('restaurants');
        runSearch();
      } else {
        foodsSearch.value = text;
        setSource('foods');
        renderChips();
      }
    },
  };
}
