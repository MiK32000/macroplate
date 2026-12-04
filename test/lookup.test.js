import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { createLookup, fixCaps, normalizePortions, normalizeSearch } from '../server/lookup.js';
import { chainByName, findChain } from '../public/js/chains.js';
import { guessModel } from '../public/js/food-category.js';

// Shaped like real USDA FoodData Central search responses (values are per 100 g).
const nutrients = (kcal, p, c, f) => [
  { nutrientId: 1008, value: kcal }, { nutrientId: 1003, value: p }, { nutrientId: 1005, value: c }, { nutrientId: 1004, value: f },
];
const SEARCH = {
  totalHits: 4,
  foods: [
    { fdcId: 170722, description: "McDONALD'S, BIG MAC", dataType: 'SR Legacy', foodNutrients: nutrients(257, 11.8, 20.1, 15) },
    { fdcId: 2706030, description: 'Big Mac (McDonalds)', dataType: 'Survey (FNDDS)', foodNutrients: nutrients(261, 11.94, 21.53, 14.1) },
    {
      fdcId: 999001, description: 'CHICK-FIL-A SAUCE, 16 FL OZ', brandName: 'CHICK-FIL-A', brandOwner: 'T. Marzetti Company',
      dataType: 'Branded', servingSize: 28, servingSizeUnit: 'g', householdServingFullText: '2 tbsp', foodNutrients: nutrients(464, 0.7, 28.6, 38.6),
    },
    { fdcId: 5, description: 'No nutrients at all', dataType: 'SR Legacy', foodNutrients: [] },
  ],
};
const DETAIL = {
  fdcId: 170722,
  description: "McDONALD'S, BIG MAC",
  foodPortions: [
    { amount: 1, modifier: 'sandwich', gramWeight: 219, measureUnit: { name: 'undetermined' } },
    { portionDescription: '1 sandwich', gramWeight: 219 },
    { portionDescription: 'Quantity not specified', gramWeight: 100 },
    { amount: 1, modifier: 'package', gramWeight: 0, measureUnit: { name: 'undetermined' } },
  ],
};

describe('lookup helpers', () => {
  test('USDA capital letters become readable names', () => {
    assert.equal(fixCaps('BIG MAC'), 'Big Mac');
    assert.equal(fixCaps("WENDY'S SINGLE"), "Wendy's Single");
    assert.equal(fixCaps('BBQ RIBS with SAUCE'), 'BBQ Ribs with Sauce');
    assert.equal(fixCaps('Burrito bowl, chicken'), 'Burrito bowl, chicken'); // already readable: untouched
  });

  test('search results are cleaned up and carry per-100 g macros', () => {
    const results = normalizeSearch(SEARCH);
    assert.equal(results.length, 3); // the entry with no nutrients is dropped
    const bigMac = results[0];
    assert.equal(bigMac.brand, "McDonald's");
    assert.equal(bigMac.name, 'Big Mac');
    assert.deepEqual(bigMac.per100, { calories: 257, protein: 11.8, carbs: 20.1, fat: 15 });
    assert.equal(bigMac.category, 'burger');
    assert.equal(results[1].brand, "McDonald's"); // brand taken from "(McDonalds)"
    assert.equal(results[1].name, 'Big Mac');
    const sauce = results[2];
    assert.equal(sauce.brand, 'Chick-fil-A');
    assert.deepEqual(sauce.serving, { grams: 28, label: '2 tbsp (28 g)' });
  });

  test('portions are named, weighed, de-duplicated and skip empty ones', () => {
    assert.deepEqual(normalizePortions(DETAIL), [{ label: '1 sandwich', grams: 219 }]);
    assert.deepEqual(normalizePortions({ servingSize: 30, servingSizeUnit: 'g', householdServingFullText: '1 cup' }), [{ label: '1 cup (30 g)', grams: 30 }]);
  });

  test('restaurants are recognised however they are spoken or typed', () => {
    assert.equal(findChain("a Big Mac from McDonald's")?.chain.name, "McDonald's");
    assert.equal(findChain('mcdonalds fries')?.chain.name, "McDonald's");
    assert.equal(findChain('Chick fil A nuggets')?.chain.name, 'Chick-fil-A');
    assert.equal(findChain('dunkin donuts coffee')?.chain.name, "Dunkin'");
    assert.equal(findChain('I had a sandwich'), null);
    assert.equal(findChain('subwayish thing'), null); // whole words only
    assert.equal(chainByName('TACO BELL')?.id, 'tacobell');
  });

  test('foods get a sensible 3D model from their name', () => {
    assert.equal(guessModel('McNuggets 10 piece').category, 'meat');
    assert.equal(guessModel('Medium french fries').category, 'root');
    assert.equal(guessModel('Chicken nuggets, 10 pc').category, 'meat');
    assert.equal(guessModel('Caesar salad').category, 'salad');
    assert.equal(guessModel('Grilled salmon').category, 'fish');
    assert.equal(guessModel('Cheddar cheese').category, 'dairy');
    assert.equal(guessModel('Something unrecognisable').category, 'other');
    assert.deepEqual(guessModel(undefined), { category: 'other', color: null, variant: null });
  });

  // "category" or "category/variant", as the 3D model builder receives them.
  const look = (name) => { const m = guessModel(name); return m.variant ? `${m.category}/${m.variant}` : m.category; };

  test('burgers, sandwiches and wraps each get their own model', () => {
    for (const name of ['Big Mac', 'Whopper with cheese', 'Quarter Pounder with Cheese', 'Double Cheeseburger', 'Hamburger']) {
      assert.equal(look(name), 'burger', name);
    }
    for (const name of ['Chicken sandwich', 'McChicken', 'Italian sub', 'Turkey hoagie', 'Philly cheesesteak']) {
      assert.equal(look(name), 'sandwich', name);
    }
    assert.equal(look('Hot dog'), 'sandwich/hotdog');
    for (const name of ['Chicken burrito', 'Crunchy taco', 'Chicken wrap', 'Cheese quesadilla', 'Crunchwrap Supreme']) {
      assert.equal(look(name), 'wrap', name);
    }
  });

  test('pizza has its own model, with a plain variant for cheese pizza', () => {
    assert.equal(look('Pepperoni pizza slice'), 'pizza');
    assert.equal(look('Cheese pizza slice'), 'pizza/plain');
    assert.equal(look('Margherita pizza'), 'pizza/plain');
  });

  test('soups are soups (not the noodles or beans in them) and take their broth color from the name', () => {
    assert.equal(look('Zuppa Toscana soup'), 'soup');
    assert.equal(look('Chicken noodle soup'), 'soup/noodle');
    assert.equal(look('Pasta e fagioli'), 'soup/noodle');
    assert.equal(look('Minestrone'), 'soup');
    assert.equal(look('Clam chowder'), 'soup');
    assert.equal(look('Lobster bisque'), 'soup');
    assert.equal(guessModel('Tomato soup').color, '#c9552f');
    assert.equal(guessModel('Zuppa Toscana soup').color, '#ead9a8');
    assert.equal(guessModel('Chicken noodle soup').color, '#e0b050');
    assert.equal(look('Spaghetti'), 'pasta'); // noodles on their own are still pasta
  });

  test('drinks get a cup: hot ones a paper cup, cold ones a straw, colored by what is in them', () => {
    assert.equal(look('Vanilla latte'), 'drink/hot');
    assert.equal(look('Hot tea'), 'drink/hot');
    for (const name of ['Iced vanilla latte', 'Strawberry milkshake', 'Orange juice', 'Cola', 'Sweet tea', 'Mango smoothie', 'Frozen lemonade']) {
      assert.equal(look(name), 'drink', name);
    }
    assert.equal(guessModel('Strawberry milkshake').color, '#f08aa8');
    assert.equal(guessModel('Orange juice').color, '#f5a623');
    assert.equal(guessModel('Cola').color, '#4a2c1c');
  });

  test('dishes that merely contain a drink or dish word keep their own model', () => {
    assert.equal(look('Coffee cake'), 'sweet');
    assert.equal(look('Chocolate chip cookie'), 'sweet');
    assert.equal(look('Mac and cheese'), 'pasta');
    assert.equal(look('Egg McMuffin'), 'egg');
    assert.equal(look('Chicken tenders'), 'meat');
  });
});

describe('lookup API', () => {
  let server;
  let base;
  let db;
  let calls;
  let respond;

  const fakeFetch = async (url, init) => {
    calls.push({ url: new URL(url), headers: init.headers });
    return respond(url);
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  before(async () => {
    db = await openDb({ file: ':memory:' });
    const lookup = createLookup({ apiKey: 'test-secret-key', fetchImpl: fakeFetch });
    const app = createApp({ db, pepper: 'test-pepper-test-pepper-test-pepper-1234', bcryptRounds: 4, limits: { registerPerHour: 100 }, lookup });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  async function signedIn(email) {
    const res = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Lu', email, password: 'correct horse battery' }),
    });
    assert.equal(res.status, 201);
    const cookie = res.headers.getSetCookie()[0].split(';')[0];
    return async (path) => {
      const r = await fetch(base + path, { headers: { Cookie: cookie } });
      return { status: r.status, text: await r.text(), headers: r.headers };
    };
  }

  test('needs a signed-in user and valid input', async () => {
    calls = [];
    assert.equal((await fetch(`${base}/api/lookup?q=big+mac`)).status, 401);
    const get = await signedIn('lookup1@example.com');
    assert.equal((await get('/api/lookup')).status, 400);
    assert.equal((await get('/api/lookup?q=a')).status, 400);
    assert.equal((await get(`/api/lookup?q=${'x'.repeat(81)}`)).status, 400);
    assert.equal((await get('/api/lookup/portions/abc')).status, 400);
    assert.equal(calls.length, 0, 'bad requests must not reach USDA');
  });

  test('returns ranked, cleaned results and keeps the API key on the server', async () => {
    calls = [];
    respond = () => json(SEARCH);
    const get = await signedIn('lookup2@example.com');
    const res = await get("/api/lookup?q=big+mac&brand=McDonald's");
    assert.equal(res.status, 200);
    const body = JSON.parse(res.text);
    assert.equal(body.source, 'USDA FoodData Central');
    assert.equal(body.results[0].brand, "McDonald's");
    assert.equal(body.results[0].name, 'Big Mac');
    assert.ok(!res.text.includes('test-secret-key'));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.searchParams.get('query'), "McDonald's big mac");
    assert.equal(calls[0].headers['X-Api-Key'], 'test-secret-key');
    assert.ok(!calls[0].url.href.includes('test-secret-key'), 'the key must not be in the URL');
  });

  test('caches repeat searches and portions', async () => {
    calls = [];
    respond = (url) => (String(url).includes('/food/') ? json(DETAIL) : json(SEARCH));
    const get = await signedIn('lookup3@example.com');
    await get('/api/lookup?q=cache+me');
    await get('/api/lookup?q=Cache+Me');
    assert.equal(calls.length, 1);
    const portions = JSON.parse((await get('/api/lookup/portions/170722')).text).portions;
    assert.deepEqual(portions, [{ label: '1 sandwich', grams: 219 }]);
    await get('/api/lookup/portions/170722');
    assert.equal(calls.length, 2);
  });

  test('maps provider trouble to friendly errors', async () => {
    const get = await signedIn('lookup4@example.com');
    respond = () => json({ error: 'quota' }, 429);
    let res = await get('/api/lookup?q=quota+case');
    assert.equal(res.status, 503);
    assert.match(JSON.parse(res.text).error, /busy/i);

    respond = () => json({}, 500);
    res = await get('/api/lookup?q=server+error');
    assert.equal(res.status, 502);

    respond = () => { throw new Error('socket hang up'); };
    res = await get('/api/lookup?q=network+down');
    assert.equal(res.status, 504);
  });

  test('limits how fast one user can search', async () => {
    respond = () => json(SEARCH);
    const get = await signedIn('lookup5@example.com');
    let last;
    for (let i = 0; i < 42; i++) last = await get('/api/lookup?q=same+thing');
    assert.equal(last.status, 429);
  });
});
