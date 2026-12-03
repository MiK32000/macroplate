import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.js';
import { initSchema, isUniqueViolation } from '../server/db.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The whole server suite, run against whichever database `openTestDb` returns (fresh and empty).
 * test/sqlite.test.js, test/postgres.test.js and test/postgres-wire.test.js each call it, so the same
 * behaviour is proven on every database the app can run on.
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

    async function signUp(api, email, extra = {}) {
      const res = await api('POST', '/api/auth/register', { email, password: 'correct horse battery', ...extra });
      assert.equal(res.status, 201);
      return res;
    }

    describe('accounts', () => {
      test('stores neither the email nor the password in readable form', async () => {
        const api = client();
        const res = await signUp(api, 'Hash.Me@Example.com');
        assert.match(res.setCookie, /HttpOnly/i);
        assert.match(res.setCookie, /SameSite=Lax/i);

        const row = (await db.all('SELECT * FROM users')).find((u) => u.public_id === res.body.user.accountId);
        assert.match(row.email_hash, /^[0-9a-f]{64}$/);
        assert.match(row.password_hash, /^\$2[aby]\$/);
        const dump = JSON.stringify(await db.all('SELECT * FROM users'));
        assert.ok(!dump.toLowerCase().includes('hash.me@example.com'));
        assert.ok(!dump.includes('correct horse battery'));
      });

      test('e-mail matching ignores case and rejects duplicates', async () => {
        await signUp(client(), 'dupe@example.com');
        const again = await client()('POST', '/api/auth/register', { email: 'DUPE@example.com', password: 'another password' });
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
        assert.match(res.body.user.accountId, UUID);
        assert.equal((await ok('GET', '/api/auth/me')).status, 200);
      });

      test('rejects short passwords and bad e-mails', async () => {
        const short = await client()('POST', '/api/auth/register', { email: 'short@example.com', password: 'short' });
        assert.equal(short.status, 400);
        const bad = await client()('POST', '/api/auth/register', { email: 'not-an-email', password: 'long enough pw' });
        assert.equal(bad.status, 400);
      });

      test('locks an account out after repeated wrong passwords', async () => {
        await signUp(client(), 'brute@example.com');
        let last;
        for (let i = 0; i < 9; i++) {
          last = await client()('POST', '/api/auth/login', { email: 'brute@example.com', password: `guess number ${i}` });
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

    describe('privacy: personal data is not kept online', () => {
      test('the account id is random, stable per account, and says nothing about the person', async () => {
        const a = client();
        const b = client();
        const first = await signUp(a, 'priv-a@example.com', { displayName: 'Alice Anderson' });
        const second = await signUp(b, 'priv-b@example.com');
        assert.match(first.body.user.accountId, UUID);
        assert.notEqual(first.body.user.accountId, second.body.user.accountId);
        assert.deepEqual(Object.keys(first.body.user), ['accountId']);
        assert.equal((await a('GET', '/api/auth/me')).body.user.accountId, first.body.user.accountId);
        const login = await client()('POST', '/api/auth/login', { email: 'priv-a@example.com', password: 'correct horse battery' });
        assert.equal(login.body.user.accountId, first.body.user.accountId);
      });

      test('a name sent at sign-up is ignored, not stored', async () => {
        await signUp(client(), 'priv-name@example.com', { displayName: 'Zebediah Quux' });
        const dump = JSON.stringify(await db.all('SELECT * FROM users'));
        assert.ok(!dump.includes('Zebediah'));
        assert.ok((await db.all('SELECT display_name FROM users')).every((u) => u.display_name === ''));
      });

      test('there are no tables, or routes, for meals, plans, calendar or settings', async () => {
        for (const table of ['food_logs', 'planned_meals', 'user_settings']) {
          await assert.rejects(db.all(`SELECT * FROM ${table}`), undefined, `${table} should not exist`);
        }
        const api = client();
        await signUp(api, 'priv-routes@example.com');
        const day = `start=${Date.now() - 1000}&end=${Date.now() + 1000}`;
        for (const [method, path, body] of [
          ['GET', `/api/plate?${day}`], ['GET', `/api/calendar?${day}&tz=UTC`], ['GET', `/api/day?${day}`], ['GET', '/api/settings'],
          ['POST', '/api/foods', { name: 'x' }], ['POST', '/api/meals', { name: 'x' }], ['POST', '/api/meals/bulk', { name: 'x' }],
          ['PUT', '/api/settings', {}], ['DELETE', '/api/foods/1'],
        ]) {
          assert.equal((await api(method, path, body)).status, 404, `${method} ${path}`);
        }
      });

      test('what remains still needs a signed-in user', async () => {
        assert.equal((await client()('GET', '/api/lookup?q=banana')).status, 401);
        assert.equal((await client()('GET', '/api/legacy')).status, 401);
        assert.equal((await client()('DELETE', '/api/legacy')).status, 401);
      });
    });

    describe('moving older server-side data to the device', () => {
      const makeLegacyTables = () => db.exec(`
        CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, color TEXT, variant TEXT,
          grams DOUBLE PRECISION NOT NULL, calories DOUBLE PRECISION NOT NULL, protein DOUBLE PRECISION NOT NULL, carbs DOUBLE PRECISION NOT NULL,
          fat DOUBLE PRECISION NOT NULL, eaten_at DOUBLE PRECISION NOT NULL, created_at DOUBLE PRECISION NOT NULL);
        CREATE TABLE planned_meals (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, scheduled_at DOUBLE PRECISION NOT NULL,
          items TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL);
        CREATE TABLE user_settings (user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at DOUBLE PRECISION NOT NULL);
      `);

      test('is empty for new accounts, and hands over only the signed-in user\'s data, then erases it', async () => {
        const alice = client();
        const bob = client();
        const a = await signUp(alice, 'legacy-a@example.com');
        const b = await signUp(bob, 'legacy-b@example.com');
        const empty = await alice('GET', '/api/legacy');
        assert.deepEqual(empty.body, { empty: true });

        await makeLegacyTables();
        try {
          const idOf = async (accountId) => (await db.get('SELECT id FROM users WHERE public_id = ?', [accountId])).id;
          const [aliceId, bobId] = [await idOf(a.body.user.accountId), await idOf(b.body.user.accountId)];
          await db.run("UPDATE users SET display_name = 'Old Alice' WHERE id = ?", [aliceId]);
          // ids are given explicitly: only SQLite numbers a bare INTEGER PRIMARY KEY by itself
          const food = (id, user, name) => db.run(
            `INSERT INTO food_logs (id, user_id, name, category, color, variant, grams, calories, protein, carbs, fat, eaten_at, created_at)
             VALUES (?, ?, ?, 'meat', NULL, NULL, 150, 248, 46.5, 0, 5.4, 1700000000000, 1700000000001)`, [id, user, name]);
          await food(1, aliceId, 'Alice chicken');
          await food(2, bobId, 'Bob chicken');
          await db.run('INSERT INTO planned_meals (id, user_id, name, scheduled_at, items, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [1, aliceId, 'Dinner', 1800000000000, '[{"name":"Rice","category":"rice","grams":180}]', 1700000000002]);
          await db.run('INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)', [aliceId, '{"calorieLimit":1800}', 1700000000003]);

          const got = await alice('GET', '/api/legacy');
          assert.equal(got.status, 200);
          assert.equal(got.body.empty, false);
          assert.equal(got.body.displayName, 'Old Alice');
          assert.deepEqual(got.body.foods.map((f) => f.name), ['Alice chicken']); // never Bob's
          assert.equal(got.body.foods[0].eatenAt, 1700000000000);
          assert.deepEqual(got.body.meals[0].items, [{ name: 'Rice', category: 'rice', grams: 180 }]);
          assert.equal(got.body.settings.calorieLimit, 1800);

          assert.equal((await alice('DELETE', '/api/legacy')).status, 200);
          assert.deepEqual((await alice('GET', '/api/legacy')).body, { empty: true });
          assert.equal((await db.get('SELECT display_name FROM users WHERE id = ?', [aliceId])).display_name, '');
          assert.equal((await bob('GET', '/api/legacy')).body.foods[0].name, 'Bob chicken'); // untouched
        } finally {
          await db.exec('DROP TABLE food_logs; DROP TABLE planned_meals; DROP TABLE user_settings;');
        }
      });
    });

    describe('request hardening', () => {
      test('blocks cross-site writes and non-JSON bodies', async () => {
        const api = client();
        await signUp(api, 'csrf@example.com');
        const cross = await api('POST', '/api/auth/logout', {}, { Origin: 'https://evil.example' });
        assert.equal(cross.status, 403);
        const res = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
        assert.equal(res.status, 415);
      });

      test('sends a strict content security policy, with the microphone allowed only for this site', async () => {
        const res = await fetch(`${base}/`);
        assert.equal(res.status, 200);
        assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
        assert.match(res.headers.get('content-security-policy'), /script-src 'self' 'sha256-/);
        assert.match(res.headers.get('permissions-policy'), /microphone=\(self\)/);
        assert.match(res.headers.get('permissions-policy'), /camera=\(\)/);
      });
    });

    describe('database layer', () => {
      const insertUser = 'INSERT INTO users (email_hash, password_hash, public_id, created_at) VALUES (?, ?, ?, ?)';

      test('reports which database it is on and recognises a duplicate e-mail hash', async () => {
        assert.ok(['sqlite', 'pg'].includes(db.dialect));
        await db.run(insertUser, ['dup-hash', 'x', 'dup-public', Date.now()]);
        await assert.rejects(db.run(insertUser, ['dup-hash', 'x', 'dup-public-2', Date.now()]), (err) => isUniqueViolation(err));
      });

      test('account ids are unique too', async () => {
        await assert.rejects(db.run(insertUser, ['other-hash', 'x', 'dup-public', Date.now()]), (err) => isUniqueViolation(err));
      });

      test('a different kind of failure is not mistaken for a duplicate', async () => {
        await assert.rejects(db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', ['t', 999999, 1, 2]),
          (err) => !isUniqueViolation(err));
      });

      test('RETURNING id gives back the new row id as a number', async () => {
        const row = await db.get('INSERT INTO users (email_hash, password_hash, created_at) VALUES (?, ?, ?) RETURNING id', ['ret-hash', 'x', Date.now()]);
        assert.equal(typeof row.id, 'number');
        assert.equal((await db.get('SELECT email_hash FROM users WHERE id = ?', [row.id])).email_hash, 'ret-hash');
      });

      test('deleting a user removes their sessions (cascade)', async () => {
        const { id } = await db.get('INSERT INTO users (email_hash, password_hash, created_at) VALUES (?, ?, ?) RETURNING id', ['cascade-hash', 'x', Date.now()]);
        await db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', ['cascade-token', id, 1, 2]);
        assert.equal((await db.run('DELETE FROM users WHERE id = ?', [id])).changes, 1);
        assert.equal(await db.get('SELECT 1 AS x FROM sessions WHERE token_hash = ?', ['cascade-token']), undefined);
      });

      test('upgrades a database made by an older version: adds account ids, keeps every row', async () => {
        const old = await openTestDb(); // a separate, fresh database
        try {
          await old.exec(`
            DROP TABLE sessions; DROP TABLE users;
            CREATE TABLE users (id INTEGER PRIMARY KEY, email_hash TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
              display_name TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL);
            INSERT INTO users (id, email_hash, password_hash, display_name, created_at) VALUES (1, 'e1', 'p1', 'Old One', 1), (2, 'e2', 'p2', 'Old Two', 2);
          `);
          await initSchema(old);
          const rows = await old.all('SELECT id, email_hash, display_name, public_id FROM users ORDER BY id');
          assert.equal(rows.length, 2);
          assert.deepEqual(rows.map((r) => r.display_name), ['Old One', 'Old Two']); // kept until moved to a device
          assert.ok(rows.every((r) => UUID.test(r.public_id)));
          assert.notEqual(rows[0].public_id, rows[1].public_id);
          await initSchema(old); // running it again changes nothing
          assert.deepEqual((await old.all('SELECT public_id FROM users ORDER BY id')).map((r) => r.public_id), rows.map((r) => r.public_id));
        } finally {
          await old.close();
          await old.cleanup?.();
        }
      });
    });
  });
}
