import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.js';
import { isUniqueViolation } from '../server/db.js';

/**
 * The whole API suite, run against whichever database `openTestDb` returns (fresh and empty).
 * test/sqlite.test.js and test/postgres.test.js each call it, so the same behaviour is
 * proven on both databases the app can run on.
 */
export function runSuite(label, openTestDb) {
  describe(label, () => {
    let server;
    let base;
    let db;

    before(async () => {
      db = await openTestDb();
      const app = createApp({
        db,
        pepper: 'test-pepper-test-pepper-test-pepper-1234',
        bcryptRounds: 4,
        limits: { registerPerHour: 1000, loginPerIp: 1000 },
      });
      server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
      base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
      await db.cleanup?.();
    });
    /** A tiny cookie-keeping client, one per simulated browser. */
    function client() {
      let cookie = '';
      return async (method, path, body, headers = {}) => {
        const res = await fetch(base + path, {
          method,
          headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const set = res.headers.getSetCookie().find((c) => c.startsWith('sid='));
        if (set) cookie = set.split(';')[0].startsWith('sid=;') ? '' : set.split(';')[0];
        return { status: res.status, body: await res.json().catch(() => null), setCookie: set };
      };
    }

    const day = () => {
      const now = new Date();
      return {
        start: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
        end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(),
      };
    };
    const plateUrl = () => `/api/plate?start=${day().start}&end=${day().end}`;
    const chicken = { name: 'Chicken breast', category: 'meat', grams: 150, calories: 248, protein: 46.5, carbs: 0, fat: 5.4 };

    async function signUp(api, email, name = 'Sam') {
      const res = await api('POST', '/api/auth/register', { displayName: name, email, password: 'correct horse battery' });
      assert.equal(res.status, 201);
      return res;
    }

    describe('accounts', () => {
      test('stores neither the email nor the password in readable form', async () => {
        const api = client();
        const res = await signUp(api, 'Hash.Me@Example.com');
        assert.match(res.setCookie, /HttpOnly/i);
        assert.match(res.setCookie, /SameSite=Lax/i);

        const row = (await db.all('SELECT * FROM users')).find((u) => u.display_name === 'Sam');
        assert.match(row.email_hash, /^[0-9a-f]{64}$/);
        assert.match(row.password_hash, /^\$2[aby]\$/);
        const dump = JSON.stringify((await db.all('SELECT * FROM users')));
        assert.ok(!dump.toLowerCase().includes('hash.me@example.com'));
        assert.ok(!dump.includes('correct horse battery'));
      });

      test('e-mail matching ignores case and rejects duplicates', async () => {
        const api = client();
        await signUp(api, 'dupe@example.com');
        const again = await client()('POST', '/api/auth/register', { displayName: 'X', email: 'DUPE@example.com', password: 'another password' });
        assert.equal(again.status, 409);
      });

      test('login works with the right password only', async () => {
        await signUp(client(), 'login@example.com');
        const wrong = await client()('POST', '/api/auth/login', { email: 'login@example.com', password: 'wrong password!' });
        assert.equal(wrong.status, 401);
        const unknown = await client()('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'wrong password!' });
        assert.equal(unknown.status, 401);
        assert.equal(unknown.body.error, wrong.body.error); // does not reveal which part was wrong

        const ok = client();
        const res = await ok('POST', '/api/auth/login', { email: ' LOGIN@example.com ', password: 'correct horse battery' });
        assert.equal(res.status, 200);
        assert.equal((await ok('GET', '/api/auth/me')).body.user.displayName, 'Sam');
      });

      test('rejects short passwords and bad e-mails', async () => {
        const short = await client()('POST', '/api/auth/register', { displayName: 'A', email: 'short@example.com', password: 'short' });
        assert.equal(short.status, 400);
        const bad = await client()('POST', '/api/auth/register', { displayName: 'A', email: 'not-an-email', password: 'long enough pw' });
        assert.equal(bad.status, 400);
      });

      test('locks an account out after repeated wrong passwords', async () => {
        await signUp(client(), 'brute@example.com');
        let last;
        for (let i = 0; i < 9; i++) {
          last = await client()('POST', '/api/auth/login', { email: 'brute@example.com', password: 'guess number ' + i });
        }
        assert.equal(last.status, 429);
        // Even the right password is refused while locked.
        const right = await client()('POST', '/api/auth/login', { email: 'brute@example.com', password: 'correct horse battery' });
        assert.equal(right.status, 429);
      });

      test('logout ends the session', async () => {
        const api = client();
        await signUp(api, 'bye@example.com');
        assert.equal((await api('GET', '/api/auth/me')).status, 200);
        await api('POST', '/api/auth/logout', {});
        assert.equal((await api('GET', '/api/auth/me')).status, 401);
      });
    });

    describe('plate data', () => {
      test('requires sign-in', async () => {
        assert.equal((await client()('GET', plateUrl())).status, 401);
      });

      test('shows eaten food, else the next planned meal, else an empty plate', async () => {
        const api = client();
        await signUp(api, 'modes@example.com');

        let plate = (await api('GET', plateUrl())).body;
        assert.equal(plate.mode, 'empty');

        const soon = Date.now() + 2 * 3600_000;
        const meal = await api('POST', '/api/meals', { name: 'Lunch', scheduledAt: soon, items: [chicken] });
        assert.equal(meal.status, 201);
        plate = (await api('GET', plateUrl())).body;
        assert.equal(plate.mode, 'planned');
        assert.equal(plate.next.name, 'Lunch');
        assert.equal(plate.next.scheduledAt, soon);

        await api('POST', '/api/foods', chicken);
        plate = (await api('GET', plateUrl())).body;
        assert.equal(plate.mode, 'eaten');
        assert.equal(plate.eaten.length, 1);
        assert.equal(plate.totals.calories, 248);
      });

      test('users only ever see and change their own data', async () => {
        const alice = client();
        const bob = client();
        await signUp(alice, 'alice@example.com', 'Alice');
        await signUp(bob, 'bob@example.com', 'Bob');

        const added = await alice('POST', '/api/foods', chicken);
        const meal = await alice('POST', '/api/meals', { name: 'Dinner', scheduledAt: Date.now() + 3600_000, items: [chicken] });

        const bobPlate = (await bob('GET', plateUrl())).body;
        assert.equal(bobPlate.mode, 'empty');
        assert.equal(bobPlate.eaten.length, 0);
        assert.equal(bobPlate.upcoming.length, 0);

        assert.equal((await bob('DELETE', `/api/foods/${added.body.food.id}`)).status, 404);
        assert.equal((await bob('DELETE', `/api/meals/${meal.body.meal.id}`)).status, 404);
        assert.equal((await alice('GET', plateUrl())).body.eaten.length, 1);
      });

      test('validates food input', async () => {
        const api = client();
        await signUp(api, 'valid@example.com');
        assert.equal((await api('POST', '/api/foods', { ...chicken, category: 'dragon' })).status, 400);
        assert.equal((await api('POST', '/api/foods', { ...chicken, grams: -5 })).status, 400);
        assert.equal((await api('POST', '/api/foods', { ...chicken, color: 'red' })).status, 400);
        assert.equal((await api('POST', '/api/foods', { ...chicken, eatenAt: Date.now() + 86_400_000 })).status, 400);
        assert.equal((await api('POST', '/api/meals', { name: 'Empty', scheduledAt: Date.now() + 3600_000, items: [] })).status, 400);
      });
    });

    describe('settings', () => {
      test('start as defaults, save, and stay private to each user', async () => {
        const a = client();
        const b = client();
        await signUp(a, 'set-a@example.com');
        await signUp(b, 'set-b@example.com');

        const first = (await a('GET', '/api/settings')).body.settings;
        assert.equal(first.calorieLimit, 2000);
        assert.equal(first.theme, 'auto');
        assert.deepEqual(first.servings, {});

        const saved = await a('PUT', '/api/settings', {
          theme: 'dark', accent: 'blue', plate: 'slate', background: 'ocean', spin: false, hints: false,
          calorieLimit: 2400, weekStart: 1, swipe: 'natural', servings: { chicken: 220, rice: 90 },
        });
        assert.equal(saved.status, 200);
        const again = (await a('GET', '/api/settings')).body.settings;
        assert.equal(again.calorieLimit, 2400);
        assert.equal(again.servings.chicken, 220);
        assert.equal(again.swipe, 'natural');

        assert.equal((await b('GET', '/api/settings')).body.settings.calorieLimit, 2000);
      });

      test('rejects invalid values and ignores unknown keys', async () => {
        const api = client();
        await signUp(api, 'set-bad@example.com');
        assert.equal((await api('PUT', '/api/settings', { theme: 'neon' })).status, 400);
        assert.equal((await api('PUT', '/api/settings', { calorieLimit: 50 })).status, 400);
        assert.equal((await api('PUT', '/api/settings', { servings: { 'bad key!': 10 } })).status, 400);
        assert.equal((await api('PUT', '/api/settings', { servings: { rice: 0 } })).status, 400);
        const ok = await api('PUT', '/api/settings', { calorieLimit: 1800, isAdmin: true });
        assert.equal(ok.status, 200);
        assert.equal('isAdmin' in ok.body.settings, false);
      });
    });

    describe('calendar', () => {
      const DAY = 86_400_000;

      test('groups totals by the viewer’s local day', async () => {
        const api = client();
        await signUp(api, 'cal@example.com');

        // 03:30 UTC, 30 days ago: still "yesterday evening" in New York.
        const eatenAt = new Date(Date.now() - 30 * DAY);
        eatenAt.setUTCHours(3, 30, 0, 0);
        const utcKey = eatenAt.toISOString().slice(0, 10);
        const nyKey = new Date(eatenAt.getTime() - DAY).toISOString().slice(0, 10);

        assert.equal((await api('POST', '/api/foods', { ...chicken, eatenAt: eatenAt.getTime() })).status, 201);
        assert.equal((await api('POST', '/api/foods', { ...chicken, eatenAt: eatenAt.getTime() + 60_000 })).status, 201);

        const start = eatenAt.getTime() - 2 * DAY;
        const end = eatenAt.getTime() + 2 * DAY;
        const ny = (await api('GET', `/api/calendar?start=${start}&end=${end}&tz=America%2FNew_York`)).body.days;
        assert.equal(ny[nyKey].count, 2);
        assert.equal(ny[nyKey].calories, 496);

        const utc = (await api('GET', `/api/calendar?start=${start}&end=${end}&tz=UTC`)).body.days;
        assert.equal(utc[utcKey].count, 2);

        // An unknown time zone falls back to UTC instead of failing.
        const odd = await api('GET', `/api/calendar?start=${start}&end=${end}&tz=Not%2FA_Zone`);
        assert.equal(odd.status, 200);
        assert.equal(odd.body.days[utcKey].count, 2);
      });

      test('only counts the signed-in user and rejects oversized ranges', async () => {
        const a = client();
        const b = client();
        await signUp(a, 'cal-a@example.com');
        await signUp(b, 'cal-b@example.com');
        await a('POST', '/api/foods', chicken);
        const { start, end } = day();
        assert.deepEqual((await b('GET', `/api/calendar?start=${start}&end=${end}&tz=UTC`)).body.days, {});
        assert.equal((await a('GET', `/api/calendar?start=${start}&end=${start + 800 * DAY}`)).status, 400);
      });

      test('plans one meal across many days and lists them per day', async () => {
        const api = client();
        await signUp(api, 'span@example.com');
        const noon = (offset) => {
          const d = new Date();
          d.setDate(d.getDate() + offset);
          d.setHours(12, 0, 0, 0);
          return d.getTime();
        };
        const times = [noon(2), noon(3), noon(4)];
        const bulk = await api('POST', '/api/meals/bulk', { name: 'Meal prep', items: [chicken], times });
        assert.equal(bulk.status, 201);
        assert.equal(bulk.body.created, 3);

        const dayOne = (await api('GET', `/api/day?start=${noon(2) - 6 * 3600_000}&end=${noon(2) + 6 * 3600_000}`)).body;
        assert.equal(dayOne.planned.length, 1);
        assert.equal(dayOne.planned[0].name, 'Meal prep');
        assert.equal(dayOne.eaten.length, 0);

        const cal = (await api('GET', `/api/calendar?start=${noon(1)}&end=${noon(5)}&tz=UTC`)).body.days;
        assert.equal(Object.values(cal).reduce((n, d) => n + d.planned, 0), 3);

        const past = await api('POST', '/api/meals/bulk', { name: 'Old', items: [chicken], times: [Date.now() - 3 * DAY] });
        assert.equal(past.status, 400);
        const none = await api('POST', '/api/meals/bulk', { name: 'None', items: [chicken], times: [] });
        assert.equal(none.status, 400);
      });
    });

    describe('request hardening', () => {
      test('blocks cross-site writes and non-JSON bodies', async () => {
        const api = client();
        await signUp(api, 'csrf@example.com');
        const cross = await api('POST', '/api/foods', chicken, { Origin: 'https://evil.example' });
        assert.equal(cross.status, 403);
        const res = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
        assert.equal(res.status, 415);
      });

      test('sends a strict content security policy', async () => {
        const res = await fetch(`${base}/`);
        assert.equal(res.status, 200);
        assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
        assert.match(res.headers.get('content-security-policy'), /script-src 'self' 'sha256-/);
      });
    });

    describe('database layer', () => {
      test('reports which database it is on and recognises duplicate rows', async () => {
        assert.ok(['sqlite', 'pg'].includes(db.dialect));
        const insert = 'INSERT INTO users (email_hash, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)';
        await db.run(insert, ['dup-hash', 'x', 'Dup', Date.now()]);
        await assert.rejects(db.run(insert, ['dup-hash', 'x', 'Dup', Date.now()]), (err) => isUniqueViolation(err));
        // a different kind of failure must not be mistaken for a duplicate
        await assert.rejects(db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', ['t', 999999, 1, 2]),
          (err) => !isUniqueViolation(err));
      });

      test('RETURNING id gives back the new row id as a number', async () => {
        const row = await db.get('INSERT INTO users (email_hash, password_hash, display_name, created_at) VALUES (?, ?, ?, ?) RETURNING id',
          ['ret-hash', 'x', 'Ret', Date.now()]);
        assert.equal(typeof row.id, 'number');
        const found = await db.get('SELECT display_name FROM users WHERE id = ?', [row.id]);
        assert.equal(found.display_name, 'Ret');
      });

      test('deleting a user removes their data (cascade)', async () => {
        const { id } = await db.get('INSERT INTO users (email_hash, password_hash, display_name, created_at) VALUES (?, ?, ?, ?) RETURNING id',
          ['cascade-hash', 'x', 'Casc', Date.now()]);
        await db.run('INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)', [id, '{}', Date.now()]);
        assert.equal((await db.run('DELETE FROM users WHERE id = ?', [id])).changes, 1);
        assert.equal(await db.get('SELECT 1 AS x FROM user_settings WHERE user_id = ?', [id]), undefined);
      });
    });  });
}
