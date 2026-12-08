import { sortFoods, sortMeals } from './records.js';

// Where this device keeps a person's meals, plans, settings and name: the browser's own database
// (IndexedDB), one database per account. Nothing here is ever sent to the server.
//
// If the browser refuses IndexedDB (some private-browsing modes), a temporary in-memory store with
// the same interface is used instead, and `persistent` is false so the app can warn that nothing
// will survive closing the tab.

const FOODS = 'foods';
const MEALS = 'meals';
const META = 'meta';

const asPromise = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function openDatabase(factory, name) {
  return new Promise((resolve, reject) => {
    const open = factory.open(name, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore(FOODS, { keyPath: 'id' }).createIndex('eatenAt', 'eatenAt');
      db.createObjectStore(MEALS, { keyPath: 'id' }).createIndex('scheduledAt', 'scheduledAt');
      db.createObjectStore(META, { keyPath: 'key' });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('The local database is busy in another tab.'));
  });
}

/** Runs `work(transaction)` and resolves with its result once the transaction has committed. */
function run(db, stores, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Local database transaction aborted.'));
    Promise.resolve(work(tx)).then((r) => { result = r; }, (err) => {
      try { tx.abort(); } catch { /* already finished */ }
      reject(err);
    });
  });
}

function idbStore(db, accountId, factory, Range) {
  const name = `macroplate-${accountId}`;
  const all = (store) => run(db, [store], 'readonly', (t) => asPromise(t.objectStore(store).getAll()));

  return {
    accountId,
    persistent: true,

    foodsBetween: async (start, end) => sortFoods(await run(db, [FOODS], 'readonly',
      (t) => asPromise(t.objectStore(FOODS).index('eatenAt').getAll(Range.bound(start, end, false, true))))),
    mealsBetween: async (start, end) => sortMeals(await run(db, [MEALS], 'readonly',
      (t) => asPromise(t.objectStore(MEALS).index('scheduledAt').getAll(Range.bound(start, end, false, true))))),
    mealsFrom: async (start, limit = 10) => sortMeals(await run(db, [MEALS], 'readonly',
      (t) => asPromise(t.objectStore(MEALS).index('scheduledAt').getAll(Range.lowerBound(start))))).slice(0, limit),
    allFoods: async () => sortFoods(await all(FOODS)),
    allMeals: async () => sortMeals(await all(MEALS)),

    getMeal: (id) => run(db, [MEALS], 'readonly', (t) => asPromise(t.objectStore(MEALS).get(id))),

    putFood: (record) => run(db, [FOODS], 'readwrite', (t) => asPromise(t.objectStore(FOODS).put(record))),
    putMeals: (records) => run(db, [MEALS], 'readwrite', (t) => { for (const r of records) t.objectStore(MEALS).put(r); }),
    /**
     * Marks food from a planned meal as eaten: the foods are added and the plan is cut down to the foods still
     * to eat (or removed when none are left) in one step, or neither happens.
     */
    completeMeal: (id, foods, remaining = []) => run(db, [FOODS, MEALS], 'readwrite', async (t) => {
      const meals = t.objectStore(MEALS);
      const meal = await asPromise(meals.get(id));
      if (!meal) return false;
      for (const f of foods) t.objectStore(FOODS).put(f);
      if (remaining.length) meals.put({ ...meal, items: remaining });
      else meals.delete(id);
      return true;
    }),
    deleteFood: (id) => run(db, [FOODS], 'readwrite', async (t) => {
      const os = t.objectStore(FOODS);
      if (!(await asPromise(os.getKey(id)))) return false;
      await asPromise(os.delete(id));
      return true;
    }),
    deleteMeal: (id) => run(db, [MEALS], 'readwrite', async (t) => {
      const os = t.objectStore(MEALS);
      if (!(await asPromise(os.getKey(id)))) return false;
      await asPromise(os.delete(id));
      return true;
    }),

    getMeta: (key) => run(db, [META], 'readonly', async (t) => (await asPromise(t.objectStore(META).get(key)))?.value),
    setMeta: (key, value) => run(db, [META], 'readwrite', (t) => asPromise(t.objectStore(META).put({ key, value }))),

    counts: () => run(db, [FOODS, MEALS], 'readonly', async (t) => ({
      foods: await asPromise(t.objectStore(FOODS).count()),
      meals: await asPromise(t.objectStore(MEALS).count()),
    })),

    /** Adds records that are not here yet (matched by id). Returns how many were new. */
    addAll: ({ foods = [], meals = [] }) => run(db, [FOODS, MEALS], 'readwrite', async (t) => {
      const have = {
        foods: new Set(await asPromise(t.objectStore(FOODS).getAllKeys())),
        meals: new Set(await asPromise(t.objectStore(MEALS).getAllKeys())),
      };
      let foodsAdded = 0;
      let mealsAdded = 0;
      for (const f of foods) if (!have.foods.has(f.id)) { t.objectStore(FOODS).put(f); foodsAdded += 1; }
      for (const m of meals) if (!have.meals.has(m.id)) { t.objectStore(MEALS).put(m); mealsAdded += 1; }
      return { foodsAdded, mealsAdded };
    }),

    /** Throws away every meal and food log here and puts these in their place. */
    replaceAll: ({ foods = [], meals = [] }) => run(db, [FOODS, MEALS], 'readwrite', (t) => {
      t.objectStore(FOODS).clear();
      t.objectStore(MEALS).clear();
      for (const f of foods) t.objectStore(FOODS).put(f);
      for (const m of meals) t.objectStore(MEALS).put(m);
      return { foodsAdded: foods.length, mealsAdded: meals.length };
    }),

    close: async () => { db.close(); },

    /** Deletes this account's database from this device. */
    wipe: () => new Promise((resolve, reject) => {
      db.close();
      const request = factory.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve(); // another tab still has it open; it is deleted when that tab lets go
    }),
  };
}

function memoryStore(accountId) {
  const foods = new Map();
  const meals = new Map();
  const meta = new Map();
  const copy = (x) => structuredClone(x);
  const inRange = (value, start, end) => value >= start && value < end;

  return {
    accountId,
    persistent: false,

    foodsBetween: async (start, end) => sortFoods([...foods.values()].filter((f) => inRange(f.eatenAt, start, end))).map(copy),
    mealsBetween: async (start, end) => sortMeals([...meals.values()].filter((m) => inRange(m.scheduledAt, start, end))).map(copy),
    mealsFrom: async (start, limit = 10) => sortMeals([...meals.values()].filter((m) => m.scheduledAt >= start)).slice(0, limit).map(copy),
    allFoods: async () => sortFoods([...foods.values()]).map(copy),
    allMeals: async () => sortMeals([...meals.values()]).map(copy),

    getMeal: async (id) => (meals.has(id) ? copy(meals.get(id)) : undefined),

    putFood: async (record) => { foods.set(record.id, copy(record)); },
    putMeals: async (records) => { for (const r of records) meals.set(r.id, copy(r)); },
    completeMeal: async (id, newFoods, remaining = []) => {
      const meal = meals.get(id);
      if (!meal) return false;
      for (const f of newFoods) foods.set(f.id, copy(f));
      if (remaining.length) meals.set(id, { ...copy(meal), items: copy(remaining) });
      else meals.delete(id);
      return true;
    },
    deleteFood: async (id) => foods.delete(id),
    deleteMeal: async (id) => meals.delete(id),

    getMeta: async (key) => copy(meta.get(key)),
    setMeta: async (key, value) => { meta.set(key, copy(value)); },
    counts: async () => ({ foods: foods.size, meals: meals.size }),

    addAll: async ({ foods: newFoods = [], meals: newMeals = [] }) => {
      let foodsAdded = 0;
      let mealsAdded = 0;
      for (const f of newFoods) if (!foods.has(f.id)) { foods.set(f.id, copy(f)); foodsAdded += 1; }
      for (const m of newMeals) if (!meals.has(m.id)) { meals.set(m.id, copy(m)); mealsAdded += 1; }
      return { foodsAdded, mealsAdded };
    },
    replaceAll: async ({ foods: newFoods = [], meals: newMeals = [] }) => {
      foods.clear();
      meals.clear();
      for (const f of newFoods) foods.set(f.id, copy(f));
      for (const m of newMeals) meals.set(m.id, copy(m));
      return { foodsAdded: newFoods.length, mealsAdded: newMeals.length };
    },

    close: async () => {},
    wipe: async () => { foods.clear(); meals.clear(); meta.clear(); },
  };
}

/** Opens this account's on-device store (creating it the first time). */
export async function openStore(accountId, {
  indexedDB: factory = globalThis.indexedDB, IDBKeyRange: Range = globalThis.IDBKeyRange,
} = {}) {
  if (typeof accountId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(accountId)) throw new Error('Missing account id.');
  if (factory && Range) {
    try {
      return idbStore(await openDatabase(factory, `macroplate-${accountId}`), accountId, factory, Range);
    } catch (err) {
      console.warn('This browser would not open its local database; using temporary memory instead.', err);
    }
  }
  return memoryStore(accountId);
}
