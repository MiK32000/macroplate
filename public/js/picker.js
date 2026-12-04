import { api } from './api.js';
import { CHAINS, chainByName } from './chains.js';
import { clear, h } from './dom.js';
import { CATEGORIES, CATEGORY_META, PRESETS, macrosFor, servingFor } from './foods.js';
import { NUTRIENTS, NUTRIENT_KEYS } from './nutrients.js';
import { state } from './state.js';
import { chip, field, numberInput } from './ui.js';

// The food chooser used by the add/plan sheet and the voice review screen.
// Two sources: everyday foods (built in, instant) and restaurants / menu items (looked up).

// Quick-pick chains: the long-established ones USDA publishes menu items for (checked directly for
// McDonald's, Subway and Taco Bell). Newer chains (Chick-fil-A, Chipotle, Starbucks...) only appear
// in USDA as packaged products, so they are not offered here, though typing a name still searches.
const CHIP_IDS = ['mcdonalds', 'burgerking', 'wendys', 'tacobell', 'kfc', 'subway', 'pizzahut', 'dominos', 'dunkin', 'arbys', 'dairyqueen', 'littlecaesars'];
const POPULAR_CHAINS = CHIP_IDS.map((id) => CHAINS.find((c) => c.id === id)).filter(Boolean);
const SOURCE_NOTE = 'Menu data: USDA FoodData Central. Restaurant entries are older (around 2018) and not every chain is included, so check the restaurant\'s own nutrition page for exact numbers.';

/** One line saying whether a food comes with vitamins and minerals. */
const microNote = (m) => {
  const n = Object.keys(m.micros ?? {}).length;
  return n ? `Vitamins & minerals: ${n} of ${NUTRIENTS.length} listed` : 'No vitamin or mineral data listed for this food';
};

const kcalLabel = (item) => (item.serving
  ? `${Math.round((item.per100.calories * item.serving.grams) / 100)} kcal / serving`
  : `${Math.round(item.per100.calories)} kcal / 100 g`);

export function createPicker() {
  let source = 'foods';   // 'foods' | 'restaurants'
  let selected = null;    // { kind: 'preset', preset } | { kind: 'custom' } | { kind: 'lookup', item }
  let read = null;        // returns the current food entry from the detail inputs
  let chain = null;       // restaurant filter
  let searchToken = 0;
  let debounce = 0;

  /* ---------------------------------------------------------------- foods */
  const foodsSearch = h('input', {
    class: 'input', type: 'search', placeholder: 'Search foods…', autocomplete: 'off', 'aria-label': 'Search foods',
  });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Foods' });
  const foodsPane = h('div', { class: 'picker-pane' }, foodsSearch, chips);

  function renderChips() {
    const q = foodsSearch.value.trim().toLowerCase();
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
    for (const item of list) {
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
    else if (selected.kind === 'custom') customDetail();
    else lookupDetail(selected.item);
  }

  function presetDetail(p) {
    const own = servingFor(p, state.settings);
    const grams = numberInput(own, { min: '1', max: '5000', 'aria-label': `Grams of ${p.name}` });
    const summary = h('p', { class: 'macro-summary' });
    const note = h('p', { class: 'field-hint' });
    const update = () => {
      const m = macrosFor(p.per100, grams.value);
      summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g`;
      note.textContent = microNote(m);
    };
    grams.addEventListener('input', update);
    update();
    detail.append(
      field(`${p.name}: amount (g)`, grams, own !== p.serving ? `Your default serving (usual: ${p.serving} g).` : undefined),
      summary, note);
    read = () => ({
      name: p.name, category: p.category, color: p.color ?? null, variant: p.variant ?? null,
      grams: Number(grams.value), ...macrosFor(p.per100, grams.value),
    });
  }

  function customDetail() {
    const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'e.g. Grandma’s lasagna' });
    const category = h('select', { class: 'input' }, CATEGORIES.map((c) => h('option', { value: c, text: CATEGORY_META[c].label })));
    category.value = 'other';
    const grams = numberInput('', { min: '1', max: '5000', placeholder: '150' });
    const calories = numberInput('', { placeholder: '0' });
    const protein = numberInput('', { placeholder: '0' });
    const carbs = numberInput('', { placeholder: '0' });
    const fat = numberInput('', { placeholder: '0' });
    // Vitamins and minerals are optional: leave a box empty if the label does not say.
    const microInputs = Object.fromEntries(NUTRIENTS.map((n) => [n.key, numberInput('', { placeholder: '—', 'aria-label': `${n.label} (${n.unit})` })]));
    detail.append(
      field('Name', name),
      h('div', { class: 'grid-2' }, field('Looks like', category), field('Amount (g)', grams)),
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
        name: name.value.trim(), category: category.value, color: null, variant: null,
        grams: Number(grams.value), calories: Number(calories.value || 0),
        protein: Number(protein.value || 0), carbs: Number(carbs.value || 0), fat: Number(fat.value || 0),
        ...(Object.keys(micros).length ? { micros } : {}),
      };
    };
  }

  /** A looked-up item: "how many" x "which portion", where portions come with the data or from a second request. */
  function lookupDetail(item) {
    let portions = item.serving ? [{ label: item.serving.label, grams: item.serving.grams }] : [];
    const count = numberInput('1', { min: '0.1', max: '50', 'aria-label': 'How many' });
    const select = h('select', { class: 'input', 'aria-label': 'Portion' });
    const summary = h('p', { class: 'macro-summary' });
    const note = h('p', { class: 'field-hint' });
    const status = h('p', { class: 'hint' });

    const options = () => [...portions, { label: 'grams', grams: 1 }];
    const current = () => options()[Number(select.value)] ?? options()[0];
    const totalGrams = () => Math.max(0, (Number(count.value) || 0) * current().grams);
    const update = () => {
      const g = totalGrams();
      const m = macrosFor(item.per100, g);
      summary.textContent = `${m.calories} kcal · P ${m.protein} g · C ${m.carbs} g · F ${m.fat} g (${Math.round(g)} g)`;
      note.textContent = microNote(m);
    };
    const paintOptions = () => {
      clear(select).append(...options().map((p, i) => h('option', { value: String(i), text: p.label })));
      select.value = '0';
      count.value = current().grams === 1 ? '100' : '1';
      update();
    };
    select.addEventListener('change', () => { count.value = current().grams === 1 ? '100' : '1'; update(); });
    count.addEventListener('input', update);

    detail.append(
      h('p', { class: 'detail-title' }, h('strong', { text: item.name }), item.brand ? h('span', { class: 'result-sub', text: ` · ${item.brand}` }) : null),
      h('div', { class: 'grid-2' }, field('How many', count), field('Portion', select)),
      summary, note, status);
    paintOptions();

    if (!portions.length) {
      status.textContent = 'Looking up serving sizes…';
      api.portions(item.fdcId).then(({ portions: found }) => {
        if (selected?.item !== item) return; // the user moved on
        portions = found;
        status.textContent = found.length ? '' : 'No serving sizes on file: enter grams.';
        paintOptions();
      }).catch(() => {
        if (selected?.item === item) status.textContent = 'Could not load serving sizes: enter grams.';
      });
    }

    read = () => {
      const grams = totalGrams();
      return {
        name: [item.brand, item.name].filter(Boolean).join(' ').slice(0, 80),
        category: item.category, color: item.color ?? null, variant: item.variant ?? null,
        grams: Math.round(grams * 10) / 10, ...macrosFor(item.per100, grams),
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
      if (!(food.grams >= 1)) throw new Error('Enter how many grams.');
      return food;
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
