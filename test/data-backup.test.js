import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  BackupError, MIN_PASSPHRASE, applySnapshot, backupFileName, createBackup, readBackup, sanitizeSnapshot, snapshotFrom,
} from '../public/js/data/backup.js';
import { openStore } from '../public/js/data/store.js';

const DAY = 86_400_000;
const NOW = Date.now();
const PASS = 'correct horse battery';
const chicken = { name: 'Chicken breast', category: 'meat', color: null, variant: null, grams: 150, calories: 248, protein: 46.5, carbs: 0, fat: 5.4 };
const food = (id, eatenAt, name = 'Chicken breast') => ({ id, ...chicken, name, eatenAt, createdAt: eatenAt });
const meal = (id, scheduledAt) => ({ id, name: 'Dinner', scheduledAt, items: [chicken], createdAt: 1 });
let n = 0;
const open = () => openStore(`device-${Date.now()}-${n++}-abcdefgh`);

const sample = () => ({
  exportedAt: NOW,
  foods: [food('f1', NOW - DAY, 'Secret snack'), food('f2', NOW - 2 * DAY)],
  meals: [meal('m1', NOW + DAY)],
  settings: { theme: 'dark', accent: 'blue', calorieLimit: 1800 },
  profile: { displayName: 'Sam Example' },
});

describe('the encrypted backup file', () => {
  test('round trip: what goes in comes out', async () => {
    const file = await createBackup(sample(), PASS);
    const back = await readBackup(file, PASS);
    assert.deepEqual(back, sample());
  });

  test('the file reveals nothing about the meals', async () => {
    const file = await createBackup(sample(), PASS);
    for (const secret of ['Secret snack', 'Chicken', 'Sam Example', 'Dinner', 'calorieLimit', 'dark', PASS]) {
      assert.ok(!file.includes(secret), `the file should not contain "${secret}"`);
    }
    const header = JSON.parse(file);
    assert.equal(header.format, 'macroplate-backup');
    assert.equal(header.kdf.iterations, 600_000);
    assert.deepEqual(Object.keys(header).sort(), ['cipher', 'createdAt', 'data', 'format', 'kdf', 'version']);
  });

  test('two backups of the same data differ (fresh salt and nonce every time)', async () => {
    const a = JSON.parse(await createBackup(sample(), PASS));
    const b = JSON.parse(await createBackup(sample(), PASS));
    assert.notEqual(a.kdf.salt, b.kdf.salt);
    assert.notEqual(a.cipher.iv, b.cipher.iv);
    assert.notEqual(a.data, b.data);
  });

  test('the wrong passphrase is refused', async () => {
    const file = await createBackup(sample(), PASS);
    await assert.rejects(readBackup(file, 'wrong passphrase!'), (e) => e instanceof BackupError && /Wrong passphrase/.test(e.message));
    await assert.rejects(readBackup(file, ''), /Enter the passphrase/);
  });

  test('any tampering is detected, including the unencrypted header', async () => {
    const file = JSON.parse(await createBackup(sample(), PASS));
    const flipped = (b64) => { const bytes = Buffer.from(b64, 'base64'); bytes[bytes.length >> 1] ^= 1; return bytes.toString('base64'); };
    const variants = {
      data: { ...file, data: flipped(file.data) },
      iv: { ...file, cipher: { ...file.cipher, iv: flipped(file.cipher.iv) } },
      salt: { ...file, kdf: { ...file.kdf, salt: flipped(file.kdf.salt) } },
      iterations: { ...file, kdf: { ...file.kdf, iterations: 500_000 } },
    };
    for (const [what, changed] of Object.entries(variants)) {
      await assert.rejects(readBackup(JSON.stringify(changed), PASS), BackupError, `changing the ${what}`);
    }
  });

  test('files that are not backups, or are unsafe, are refused before any work is done', async () => {
    const file = JSON.parse(await createBackup(sample(), PASS));
    const reject = (text, pattern) => assert.rejects(readBackup(text, PASS), (e) => e instanceof BackupError && pattern.test(e.message));
    await reject('not json at all', /not a MacroPlate backup/);
    await reject('[1,2,3]', /not a MacroPlate backup/);
    await reject(JSON.stringify({ format: 'something-else' }), /not a MacroPlate backup/);
    await reject(JSON.stringify({ ...file, version: 2 }), /newer version/);
    await reject(JSON.stringify({ ...file, version: 0 }), /no longer supported/);
    await reject(JSON.stringify({ ...file, kdf: { ...file.kdf, iterations: 1 } }), /damaged/); // too weak: a trap for a downgrade
    await reject(JSON.stringify({ ...file, kdf: { ...file.kdf, iterations: 999_999_999 } }), /damaged/); // too slow: a trap for a freeze
    await reject(JSON.stringify({ ...file, kdf: { ...file.kdf, salt: 'AAAA' } }), /damaged/);
    await reject(JSON.stringify({ ...file, cipher: { name: 'ROT13', iv: file.cipher.iv } }), /damaged/);
    await reject('x'.repeat(60_000_001), /too large/);
  });

  test('a short passphrase is refused when making a backup', async () => {
    await assert.rejects(createBackup(sample(), 'short'), new RegExp(`at least ${MIN_PASSPHRASE}`));
    await assert.rejects(createBackup(sample(), undefined), BackupError);
  });

  test('says so plainly where encryption is unavailable (plain-http pages)', async () => {
    await assert.rejects(createBackup(sample(), PASS, { crypto: { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) } }), /https/);
  });

  test('file name carries the date', () => {
    assert.equal(backupFileName(new Date(2026, 11, 4)), 'macroplate-backup-2026-12-04.json');
  });
});

describe('checking what a backup contains', () => {
  test('valid records are kept; invalid ones are skipped and counted; duplicates collapse', () => {
    const raw = {
      exportedAt: NOW,
      foods: [
        food('ok1', 1000), food('ok1', 1000), // duplicate id
        { ...food('badgrams', 1000), grams: -1 },
        { ...food('badcat', 1000), category: 'dragon' },
        { id: '<script>alert(1)</script>', ...chicken, eatenAt: 1 },
        'not even an object', null, 42,
        food('ok2', 2000),
      ],
      meals: [meal('m1', 5000), { id: 'm2', name: 'x', scheduledAt: 5, items: [] }],
      settings: { theme: 'neon' },
      profile: { displayName: 12345 },
    };
    const clean = sanitizeSnapshot(raw);
    assert.deepEqual(clean.foods.map((f) => f.id), ['ok1', 'ok2']);
    assert.deepEqual(clean.meals.map((m) => m.id), ['m1']);
    // skipped: negative grams, unknown category, the script-looking id, three non-objects, and the empty meal.
    // (The repeated "ok1" is simply collapsed, not counted as bad.)
    assert.equal(clean.skipped, 7);
    assert.equal(clean.settings, null);
    assert.equal(clean.profile, null);
  });

  test('records come out in a fixed shape, with nothing extra smuggled in', () => {
    const clean = sanitizeSnapshot({ foods: [{ ...food('a', 1), isAdmin: true, __proto__: { x: 1 }, html: '<img src=x onerror=alert(1)>' }], meals: [] });
    assert.deepEqual(Object.keys(clean.foods[0]).sort(), ['calories', 'carbs', 'category', 'color', 'createdAt', 'eatenAt', 'fat', 'grams', 'id', 'name', 'protein', 'variant']);
  });

  test('absurd sizes and non-objects are rejected', () => {
    assert.throws(() => sanitizeSnapshot('text'), BackupError);
    assert.throws(() => sanitizeSnapshot(null), BackupError);
    assert.throws(() => sanitizeSnapshot({ foods: new Array(200_001).fill(0) }), /larger than this app accepts/);
    assert.deepEqual(sanitizeSnapshot({}).foods, []);
  });
});

describe('moving data between two devices', () => {
  test('device A to device B, with nothing but the file in between', async () => {
    const laptop = await open();
    await laptop.addAll({ foods: sample().foods, meals: sample().meals });
    await laptop.setMeta('settings', sample().settings);
    await laptop.setMeta('profile', sample().profile);

    const file = await createBackup(await snapshotFrom(laptop), PASS); // the only thing that travels
    const phone = await open();
    const clean = sanitizeSnapshot(await readBackup(file, PASS));
    const counts = await applySnapshot(phone, clean);
    assert.deepEqual(counts, { foodsAdded: 2, mealsAdded: 1 });
    assert.deepEqual((await phone.allFoods()).map((f) => f.id), (await laptop.allFoods()).map((f) => f.id));
    const settings = await phone.getMeta('settings'); // stored in full: what was sent, plus defaults for the rest
    assert.equal(settings.theme, 'dark');
    assert.equal(settings.accent, 'blue');
    assert.equal(settings.calorieLimit, 1800);
    assert.equal(settings.weekStart, 0);
    assert.deepEqual(await phone.getMeta('profile'), sample().profile);
  });

  test('merging both ways combines two devices\' histories, and repeating it changes nothing', async () => {
    const laptop = await open();
    const phone = await open();
    await laptop.addAll({ foods: [food('shared', 1000), food('laptop-only', 2000)], meals: [] });
    await phone.addAll({ foods: [food('shared', 1000), food('phone-only', 3000)], meals: [meal('phone-meal', NOW + DAY)] });

    const toPhone = sanitizeSnapshot(await readBackup(await createBackup(await snapshotFrom(laptop), PASS), PASS));
    const toLaptop = sanitizeSnapshot(await readBackup(await createBackup(await snapshotFrom(phone), PASS), PASS));
    assert.deepEqual(await applySnapshot(phone, toPhone), { foodsAdded: 1, mealsAdded: 0 });
    assert.deepEqual(await applySnapshot(laptop, toLaptop), { foodsAdded: 1, mealsAdded: 1 });
    assert.deepEqual(await applySnapshot(phone, toPhone), { foodsAdded: 0, mealsAdded: 0 }); // same file again: nothing new
    const ids = async (s) => (await s.allFoods()).map((f) => f.id);
    assert.deepEqual(await ids(phone), await ids(laptop));
    assert.deepEqual(await ids(phone), ['shared', 'laptop-only', 'phone-only']);
  });

  test('merging keeps this device\'s own settings and name; replacing uses the backup\'s', async () => {
    const device = await open();
    await device.setMeta('settings', { calorieLimit: 2500 });
    await device.setMeta('profile', { displayName: 'Local Name' });
    const clean = sanitizeSnapshot(sample());

    await applySnapshot(device, clean);
    assert.equal((await device.getMeta('settings')).calorieLimit, 2500);
    assert.equal((await device.getMeta('profile')).displayName, 'Local Name');

    await applySnapshot(device, clean, { replace: true });
    assert.equal((await device.getMeta('settings')).calorieLimit, 1800);
    assert.equal((await device.getMeta('profile')).displayName, 'Sam Example');
  });

  test('"replace" really replaces: what was only on this device is gone', async () => {
    const device = await open();
    await device.addAll({ foods: [food('only-here', 1)], meals: [meal('old-plan', NOW + DAY)] });
    await applySnapshot(device, sanitizeSnapshot(sample()), { replace: true });
    assert.deepEqual((await device.allFoods()).map((f) => f.id).sort(), ['f1', 'f2']);
    assert.deepEqual((await device.allMeals()).map((m) => m.id), ['m1']);
  });

  test('a backup from a device with no data is valid and harmless to merge', async () => {
    const empty = await open();
    const file = await createBackup(await snapshotFrom(empty), PASS);
    const clean = sanitizeSnapshot(await readBackup(file, PASS));
    assert.deepEqual(clean.foods, []);
    const target = await open();
    await target.addAll({ foods: [food('keep', 1)], meals: [] });
    await applySnapshot(target, clean);
    assert.equal((await target.allFoods()).length, 1);
  });
});
