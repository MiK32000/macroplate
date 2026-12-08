import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { applySnapshot, createBackup, readBackup, sanitizeSnapshot, snapshotFrom } from '../public/js/data/backup.js';
import { MAX_LABELS, cleanLabels, parseLabel, per100FromServing, withLabel, withoutLabel } from '../public/js/data/labels.js';
import { local } from '../public/js/data/local.js';
import { openStore } from '../public/js/data/store.js';
import { PRESETS, builtInNumbers, useLabels, withLabelNumbers } from '../public/js/foods.js';

const hummusLabel = {
  name: 'Hummus',
  per100: { calories: 250, protein: 7, carbs: 14, fat: 18, micros: { sodium: 464, calcium: 36 } },
};
let counter = 0;
const accountId = () => `labels-${Date.now()}-${counter++}-abcdefgh`;

describe('turning a label (per serving) into the per-100 g numbers the app stores', () => {
  test('scales macros and the listed vitamins and minerals by the serving size', () => {
    const per100 = per100FromServing({ calories: 70, protein: 2, carbs: 4, fat: 5, micros: { sodium: 130, calcium: 10 } }, 28);
    assert.equal(Math.round(per100.calories), 250);
    assert.equal(Math.round(per100.fat * 10) / 10, 17.9);
    assert.equal(Math.round(per100.micros.sodium), 464);
    assert.equal(Math.round(per100.micros.calcium * 10) / 10, 35.7);
  });

  test('a label with no vitamins gives no micros at all (the app keeps what it knew)', () => {
    const per100 = per100FromServing({ calories: 100, protein: 1, carbs: 20, fat: 1, micros: {} }, 50);
    assert.equal('micros' in per100, false);
    assert.equal(per100.calories, 200);
  });

  test('blank vitamin boxes are skipped, zero is kept', () => {
    const per100 = per100FromServing({ calories: 100, protein: 1, carbs: 20, fat: 1, micros: { iron: '', calcium: null, sodium: 0 } }, 100);
    assert.deepEqual(per100.micros, { sodium: 0 });
  });

  test('a serving size that is not 1 g to 5000 g is refused', () => {
    for (const bad of [0, 0.5, -3, 5001, NaN, 'abc', undefined]) {
      assert.throws(() => per100FromServing({ calories: 1, protein: 1, carbs: 1, fat: 1 }, bad), /serving size must be between/, `serving ${bad}`);
    }
  });
});

describe('checking one food\'s label values', () => {
  test('a good label is kept in a fixed shape', () => {
    const { id, entry } = parseLabel('hummus', hummusLabel, 1234);
    assert.equal(id, 'hummus');
    assert.equal(entry.name, 'Hummus');
    assert.equal(entry.updatedAt, 1234);
    assert.deepEqual(Object.keys(entry).sort(), ['name', 'per100', 'updatedAt']);
    assert.equal(entry.per100.calories, 250);
    assert.deepEqual(entry.per100.micros, { sodium: 464, calcium: 36 });
  });

  test('ids from search results (fdc:…) are fine; odd ids are not', () => {
    assert.equal(parseLabel('fdc:170722', hummusLabel).id, 'fdc:170722');
    for (const bad of ['', ' ', '<script>', 'a b', '../x', 'x'.repeat(41), 7, null, undefined]) {
      assert.throws(() => parseLabel(bad, hummusLabel), /Invalid food/, `id ${String(bad)}`);
    }
  });

  test('numbers outside what 100 g of food can hold are refused', () => {
    const with100 = (patch) => ({ ...hummusLabel, per100: { ...hummusLabel.per100, ...patch } });
    assert.throws(() => parseLabel('x', with100({ calories: -1 })));
    assert.throws(() => parseLabel('x', with100({ calories: 1001 })));
    assert.throws(() => parseLabel('x', with100({ protein: 101 })));
    assert.throws(() => parseLabel('x', with100({ fat: 'lots' })));
    assert.throws(() => parseLabel('x', with100({ protein: 50, carbs: 40, fat: 30 })), /more than the serving itself/);
    assert.doesNotThrow(() => parseLabel('x', with100({ protein: 30, carbs: 40, fat: 30 }))); // exactly 100 g is possible
  });

  test('a missing body, per100, or name is refused', () => {
    assert.throws(() => parseLabel('x', null), /Invalid label values/);
    assert.throws(() => parseLabel('x', { name: 'A' }), /Invalid label values/);
    assert.throws(() => parseLabel('x', { per100: hummusLabel.per100 }));
    assert.throws(() => parseLabel('x', { name: '   ', per100: hummusLabel.per100 }));
  });

  test('an unknown vitamin is dropped; an impossible amount is refused', () => {
    const { entry } = parseLabel('x', { ...hummusLabel, per100: { ...hummusLabel.per100, micros: { unobtainium: 5, iron: 2 } } });
    assert.deepEqual(entry.per100.micros, { iron: 2 });
    assert.throws(() => parseLabel('x', { ...hummusLabel, per100: { ...hummusLabel.per100, micros: { sodium: -5 } } }), /Sodium must be a number/);
  });
});

describe('a set of label values', () => {
  test('cleanLabels keeps the good, drops the bad, and ignores anything that is not an object', () => {
    const clean = cleanLabels({
      hummus: { ...hummusLabel, updatedAt: 5 },
      bad: { name: 'Bad', per100: { calories: 99999, protein: 1, carbs: 1, fat: 1 } },
      '<b>': hummusLabel,
      junk: 'text',
    });
    assert.deepEqual(Object.keys(clean), ['hummus']);
    assert.equal(clean.hummus.updatedAt, 5);
    for (const raw of [null, undefined, 'x', 3, [1, 2]]) assert.deepEqual(cleanLabels(raw), {});
  });

  test('withLabel adds or replaces, and stays within the limit; withoutLabel removes', () => {
    const entry = parseLabel('a', hummusLabel).entry;
    const one = withLabel({}, 'a', entry);
    assert.deepEqual(Object.keys(one), ['a']);
    assert.deepEqual(Object.keys(withLabel(one, 'a', { ...entry, name: 'New' })), ['a']);
    assert.equal(withLabel(one, 'a', { ...entry, name: 'New' }).a.name, 'New');
    assert.deepEqual(withoutLabel(one, 'a'), {});
    assert.deepEqual(Object.keys(one), ['a']); // the old set is untouched

    const full = Object.fromEntries(Array.from({ length: MAX_LABELS }, (_, i) => [`f${i}`, entry]));
    assert.throws(() => withLabel(full, 'one-too-many', entry), /up to 500 foods/);
    assert.doesNotThrow(() => withLabel(full, 'f0', entry)); // replacing one that is there is fine
  });
});

describe('label values in the on-device data API', () => {
  async function fresh() {
    const s = await openStore(accountId());
    local.use(s);
    return s;
  }
  afterEach(() => local.use(null));

  test('none at first; saving, replacing and restoring', async () => {
    await fresh();
    assert.deepEqual(await local.labels(), { labels: {} });
    const saved = await local.saveLabel('hummus', hummusLabel);
    assert.equal(saved.labels.hummus.per100.calories, 250);
    assert.equal(typeof saved.labels.hummus.updatedAt, 'number');
    assert.deepEqual(Object.keys((await local.labels()).labels), ['hummus']);

    const again = await local.saveLabel('hummus', { name: 'Hummus', per100: { calories: 300, protein: 8, carbs: 15, fat: 20 } });
    assert.equal(again.labels.hummus.per100.calories, 300);
    assert.equal('micros' in again.labels.hummus.per100, false); // the latest scan wins

    const rest = await local.removeLabel('hummus');
    assert.deepEqual(rest, { labels: {} });
    await assert.rejects(local.removeLabel('hummus'), (e) => e.status === 404 && /Not found/.test(e.message));
  });

  test('bad values are refused with a message to show, and nothing is saved', async () => {
    await fresh();
    await assert.rejects(local.saveLabel('hummus', { name: 'Hummus', per100: { calories: 5000, protein: 1, carbs: 1, fat: 1 } }), (e) => e.status === 400);
    await assert.rejects(local.saveLabel('not valid!', hummusLabel), /Invalid food/);
    assert.deepEqual(await local.labels(), { labels: {} });
  });

  test('each account keeps its own', async () => {
    await fresh();
    await local.saveLabel('hummus', hummusLabel);
    await fresh();
    assert.deepEqual(await local.labels(), { labels: {} });
  });
});

describe('label values in backups and in what moves to another device', () => {
  test('a backup carries them, and the other device gets them', async () => {
    const laptop = await openStore(accountId());
    await laptop.setMeta('labels', cleanLabels({ hummus: hummusLabel, 'fdc:170722': { ...hummusLabel, name: 'Big Mac' } }));
    const snapshot = await snapshotFrom(laptop);
    assert.deepEqual(Object.keys(snapshot.labels).sort(), ['fdc:170722', 'hummus']);

    const file = await createBackup(snapshot, 'correct horse battery');
    assert.ok(!file.includes('Hummus') && !file.includes('hummus'), 'the file does not reveal the labels');
    const clean = sanitizeSnapshot(await readBackup(file, 'correct horse battery'));
    const phone = await openStore(accountId());
    await applySnapshot(phone, clean);
    assert.deepEqual(Object.keys(await phone.getMeta('labels')).sort(), ['fdc:170722', 'hummus']);
  });

  test('older backups with no labels are fine and change nothing', async () => {
    const clean = sanitizeSnapshot({ foods: [], meals: [] });
    assert.deepEqual(clean.labels, {});
    const device = await openStore(accountId());
    await device.setMeta('labels', cleanLabels({ hummus: hummusLabel }));
    await applySnapshot(device, clean);
    assert.deepEqual(Object.keys(await device.getMeta('labels')), ['hummus']);
  });

  test('merging keeps this device\'s own label for a food; replacing uses the backup\'s', async () => {
    const mine = { ...hummusLabel, per100: { ...hummusLabel.per100, calories: 111 } };
    const device = await openStore(accountId());
    await device.setMeta('labels', cleanLabels({ hummus: mine }));
    const clean = sanitizeSnapshot({ foods: [], meals: [], labels: { hummus: hummusLabel, 'fdc:1': { ...hummusLabel, name: 'Other' } } });

    await applySnapshot(device, clean);
    const merged = await device.getMeta('labels');
    assert.equal(merged.hummus.per100.calories, 111);
    assert.equal(merged['fdc:1'].name, 'Other');

    await applySnapshot(device, clean, { replace: true });
    assert.equal((await device.getMeta('labels')).hummus.per100.calories, 250);
  });

  test('replacing with a backup that has none clears them', async () => {
    const device = await openStore(accountId());
    await device.setMeta('labels', cleanLabels({ hummus: hummusLabel }));
    await applySnapshot(device, sanitizeSnapshot({ foods: [], meals: [] }), { replace: true });
    assert.deepEqual(await device.getMeta('labels'), {});
  });

  test('a damaged or hostile labels section is cleaned, not trusted', () => {
    const clean = sanitizeSnapshot({
      foods: [],
      meals: [],
      labels: { ok: hummusLabel, evil: { name: '<img src=x onerror=alert(1)>', per100: { calories: 'NaN', protein: 1, carbs: 1, fat: 1 } }, __proto__: { x: 1 } },
    });
    assert.deepEqual(Object.keys(clean.labels), ['ok']);
  });
});

describe('the everyday foods take on a food\'s label numbers', () => {
  const hummus = PRESETS.find((p) => p.id === 'hummus');
  afterEach(() => useLabels({}));

  test('the preset shows the label\'s numbers, keeps the vitamins the label did not list, and can be put back', () => {
    const before = builtInNumbers(hummus);
    useLabels(cleanLabels({ hummus: hummusLabel }));
    assert.equal(hummus.per100.calories, 250);
    assert.equal(hummus.per100.fat, 18);
    assert.equal(hummus.labeled, true);
    assert.equal(hummus.per100.micros.sodium, 464);
    // Whatever the app already knew about other nutrients is still there.
    for (const [key, amount] of Object.entries(before.micros ?? {})) {
      if (key !== 'sodium' && key !== 'calcium') assert.equal(hummus.per100.micros[key], amount, key);
    }
    useLabels({});
    assert.equal(hummus.per100, before);
    assert.equal(hummus.labeled, false);
  });

  test('other foods are untouched', () => {
    const rice = PRESETS.find((p) => p.id === 'rice');
    const before = rice.per100;
    useLabels(cleanLabels({ hummus: hummusLabel }));
    assert.equal(rice.per100, before);
    assert.equal(rice.labeled, false);
  });

  test('ignores anything that is not a set of labels', () => {
    for (const bad of [null, undefined, 'x', 5]) {
      assert.doesNotThrow(() => useLabels(bad));
      assert.equal(hummus.labeled, false);
    }
  });

  test('a search result gets the numbers from its label, by id', () => {
    const item = { id: 'fdc:170722', name: 'Big Mac', per100: { calories: 257, protein: 12, carbs: 20, fat: 15 }, serving: 219 };
    assert.equal(withLabelNumbers(item), item); // nothing scanned: the very same object
    useLabels(cleanLabels({ 'fdc:170722': { name: 'Big Mac', per100: { calories: 240, protein: 11, carbs: 19, fat: 14, micros: { sodium: 400 } } } }));
    const updated = withLabelNumbers(item);
    assert.equal(updated.per100.calories, 240);
    assert.equal(updated.per100.micros.sodium, 400);
    assert.equal(updated.labeled, true);
    assert.equal(updated.serving, 219);
    assert.equal(item.per100.calories, 257); // the original result is not changed
    assert.equal(withLabelNumbers({ name: 'No id', per100: item.per100 }).per100.calories, 257);
  });
});
