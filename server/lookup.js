import { chainByName, findChain } from '../public/js/chains.js';
import { guessModel } from '../public/js/food-category.js';
import { microsFromFdc } from '../public/js/nutrients.js';
import { HttpError } from './validate.js';

// Food and restaurant lookup, backed by USDA FoodData Central (free, public domain).
//
// What it covers: generic foods, plus restaurant menu items that USDA published for the large
// older chains (McDonald's, Subway, Taco Bell and similar, mostly data from about 2018).
// Newer chains (Chick-fil-A, Chipotle, Starbucks...) appear only as packaged products.
//
// The API key stays on the server. A key from https://fdc.nal.usda.gov/api-key-signup is free;
// without one the shared DEMO_KEY is used, which allows only a few requests per hour.

const BASE = 'https://api.nal.usda.gov/fdc/v1';
export const LOOKUP_SOURCE = 'USDA FoodData Central';

const round1 = (n) => Math.round(n * 10) / 10;
const KEEP_UPPER = new Set(['BBQ', 'KFC', 'NFS', 'USDA', 'BLT', 'IHOP', 'UHT']);

/** USDA writes many names in capitals ("BIG MAC"); make them readable ("Big Mac"). */
export function fixCaps(text) {
  return String(text ?? '')
    .replace(/\b[A-Z][A-Z'&]+\b/g, (word) => (KEEP_UPPER.has(word) ? word : word[0] + word.slice(1).toLowerCase()))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Works out the restaurant (if any) and the item name from the different ways USDA labels foods. */
function brandAndName(food) {
  const description = String(food.description ?? '').trim();

  if (food.dataType === 'Branded') {
    const brand = fixCaps(food.brandName || food.brandOwner || '');
    return { brand: chainByName(brand)?.name ?? (brand || null), name: fixCaps(description) };
  }

  // SR Legacy: "McDONALD'S, BIG MAC"
  const comma = description.indexOf(',');
  if (comma > 0) {
    const prefix = description.slice(0, comma);
    const hit = findChain(prefix);
    if (hit && hit.index === 0) return { brand: hit.chain.name, name: fixCaps(description.slice(comma + 1)) };
  }

  // Survey (FNDDS): "Big Mac (McDonalds)"
  const paren = description.match(/^(.*\S)\s*\(([^)]+)\)$/);
  if (paren) {
    const hit = findChain(paren[2]);
    if (hit) return { brand: hit.chain.name, name: fixCaps(paren[1]) };
  }
  return { brand: null, name: fixCaps(description) };
}

function servingOf(food) {
  const size = Number(food.servingSize);
  const unit = String(food.servingSizeUnit ?? '').toLowerCase();
  if (!(size > 0) || !['g', 'grm', 'ml', 'mlt'].includes(unit)) return null;
  const grams = round1(size); // 1 ml of food is treated as 1 g
  const household = String(food.householdServingFullText ?? '').trim();
  return { grams, label: household ? `${household} (${grams} g)` : `${grams} g` };
}

/** Turns a USDA /foods/search response into our simple result shape. Values are per 100 g. */
export function normalizeSearch(json) {
  const out = [];
  for (const food of json?.foods ?? []) {
    const nutrients = {};
    for (const n of food.foodNutrients ?? []) nutrients[n.nutrientId ?? n.nutrient?.id] = n.value ?? n.amount;
    const protein = nutrients[1003];
    const fat = nutrients[1004];
    const carbs = nutrients[1005];
    if (![protein, fat, carbs].every(Number.isFinite)) continue;
    const calories = Number.isFinite(nutrients[1008]) ? nutrients[1008] : 4 * protein + 4 * carbs + 9 * fat;

    const { brand, name } = brandAndName(food);
    if (!name) continue;
    const model = guessModel(name);
    const micros = microsFromFdc(nutrients); // vitamins and minerals the entry lists; the rest stay unknown
    out.push({
      id: `fdc:${food.fdcId}`,
      fdcId: food.fdcId,
      name,
      brand,
      type: food.dataType,
      per100: { calories: round1(calories), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), ...(micros ? { micros } : {}) },
      serving: servingOf(food),
      category: model.category,
      color: model.color,
      variant: model.variant,
    });
  }
  return out;
}

/** Turns a USDA /food/{id} response into a short list of named portions with their weight in grams. */
export function normalizePortions(json) {
  const out = [];
  const seen = new Set();
  const add = (label, grams) => {
    const clean = String(label ?? '').replace(/\bundetermined\b/gi, '').replace(/\s+/g, ' ').trim();
    if (!clean || !(grams > 0) || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    out.push({ label: clean, grams: round1(grams) });
  };

  const own = servingOf(json ?? {});
  if (own) add(own.label, own.grams);

  for (const p of json?.foodPortions ?? []) {
    const described = p.portionDescription && !/quantity not specified/i.test(p.portionDescription) ? p.portionDescription : '';
    const built = [p.amount, p.modifier || p.measureUnit?.name].filter((x) => x !== undefined && x !== null && x !== '').join(' ');
    add(described || built, p.gramWeight);
  }
  return out.slice(0, 8);
}

/** Puts the restaurant the user asked about (and real menu items) first. */
function rank(results, { query, chain }) {
  const words = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const scored = results.map((r, index) => {
    let score = 0;
    if (chain) score += r.brand === chain.name ? 10 : r.brand ? -2 : 0;
    if (r.brand && r.type !== 'Branded') score += 3; // restaurant menu entries rather than packaged goods
    const name = r.name.toLowerCase();
    for (const w of words) if (name.includes(w)) score += 1;
    return { r, score, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((s) => s.r);
}

export function createLookup({
  apiKey = 'DEMO_KEY', fetchImpl = fetch, timeoutMs = 8000, maxEntries = 300,
} = {}) {
  const cache = new Map();
  const remember = (key, value, ttlMs) => {
    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    cache.set(key, { value, expires: Date.now() + ttlMs });
  };
  const recall = (key) => {
    const hit = cache.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) { cache.delete(key); return undefined; }
    return hit.value;
  };

  async function call(path, params) {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    let res;
    try {
      // The key travels in a header, so it never appears in a URL that could be logged.
      res = await fetchImpl(url, { headers: { 'X-Api-Key': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new HttpError(504, 'Food lookup took too long. Try again.');
    }
    // DEMO_KEY (and any key over its quota) is refused with 429, and sometimes 400/403.
    if (res.status === 429 || res.status === 403) throw new HttpError(503, 'Food lookup is busy right now. Try again in a minute.');
    if (!res.ok) throw new HttpError(502, 'Food lookup is unavailable right now.');
    return res.json();
  }

  return {
    source: LOOKUP_SOURCE,
    usingDemoKey: apiKey === 'DEMO_KEY',

    /** @param {string} q the food or menu item. @param {{brand?: string}} options the restaurant, if known */
    async search(q, { brand = null } = {}) {
      const key = `s|${(brand ?? '').toLowerCase()}|${q.toLowerCase()}`;
      const cached = recall(key);
      if (cached) return cached;
      const chain = (brand ? chainByName(brand) : null) ?? findChain(q)?.chain ?? null;
      const json = await call('/foods/search', {
        query: [brand, q].filter(Boolean).join(' '),
        pageSize: 40,
        dataType: 'Branded,SR Legacy,Survey (FNDDS)',
      });
      const results = rank(normalizeSearch(json), { query: q, chain });
      // Drop repeats of the same item.
      const seen = new Set();
      const unique = results.filter((r) => {
        const k = `${r.brand}|${r.name}|${r.per100.calories}`.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).slice(0, 15);
      remember(key, unique, 6 * 3600_000);
      return unique;
    },

    async portions(fdcId) {
      const key = `p|${fdcId}`;
      const cached = recall(key);
      if (cached) return cached;
      const portions = normalizePortions(await call(`/food/${fdcId}`, { format: 'full' }));
      remember(key, portions, 24 * 3600_000);
      return portions;
    },
  };
}
