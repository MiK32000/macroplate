import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * What the online database holds - and, just as important, what it does not:
 *
 *   users     a one-way HMAC of the e-mail, a bcrypt hash of the password, and a random account id
 *   sessions  sign-in sessions (only a hash of each session token)
 *
 * Meals, food logs, plans, settings and even the display name live ONLY on the user's own devices
 * (see public/js/data/). Nothing here can be turned back into an e-mail address or a password.
 *
 * The app talks to one tiny async interface, whichever database is underneath:
 *   DATABASE_URL set -> hosted Postgres (e.g. Neon), used in production
 *   otherwise        -> a local SQLite file, used on your own machine and in quick tests
 *
 *   db.get(sql, params)  -> first row or undefined
 *   db.all(sql, params)  -> array of rows
 *   db.run(sql, params)  -> { changes }
 *   db.exec(sql)         -> run one or more statements, no parameters
 *
 * SQL is written once with "?" placeholders and plain syntax both databases accept
 * (INSERT ... RETURNING id, ON CONFLICT ... DO UPDATE). Only the table definitions differ.
 */

/* ----------------------------------------------------------------- interface */

const toPostgresPlaceholders = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

/** Wraps a driver ({ dialect, query, exec, close }) in the interface above. */
export function makeDb({ dialect, query, exec, close }) {
  const run = dialect === 'pg' ? (sql, params) => query(toPostgresPlaceholders(sql), params) : query;
  return {
    dialect,
    get: async (sql, params = []) => (await run(sql, params)).rows[0],
    all: async (sql, params = []) => (await run(sql, params)).rows,
    run: async (sql, params = []) => ({ changes: (await run(sql, params)).rowCount }),
    exec,
    close,
  };
}

/** True when an insert failed because the value already exists (either database). */
export const isUniqueViolation = (err) => err?.code === '23505' || /UNIQUE constraint/i.test(String(err?.message));

/* -------------------------------------------------------------------- schema */

export function schema(dialect) {
  const pg = dialect === 'pg';
  const ID = pg ? 'INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const TIME = pg ? 'DOUBLE PRECISION' : 'INTEGER'; // milliseconds since 1970, exact in both
  return `
    CREATE TABLE IF NOT EXISTS users (
      id            ${ID},
      email_hash    TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name  TEXT NOT NULL DEFAULT '',
      public_id     TEXT,
      created_at    ${TIME} NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at ${TIME} NOT NULL,
      expires_at ${TIME} NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `;
}

/**
 * Brings databases created by older versions up to date. Older versions also kept food logs, plans
 * and settings here; those tables are left alone (so nothing is lost) until the owner signs in on a
 * device, which copies their data to that device and then deletes it from here (routes/legacy.js).
 */
async function upgrade(db) {
  if (db.dialect === 'pg') {
    await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id TEXT');
  } else {
    const columns = await db.all('PRAGMA table_info(users)');
    if (!columns.some((c) => c.name === 'public_id')) await db.exec('ALTER TABLE users ADD COLUMN public_id TEXT');
  }
  await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_public_id ON users(public_id)');
  for (const { id } of await db.all('SELECT id FROM users WHERE public_id IS NULL')) {
    await db.run('UPDATE users SET public_id = ? WHERE id = ?', [crypto.randomUUID(), id]);
  }
}

export async function initSchema(db) {
  await db.exec(schema(db.dialect));
  await upgrade(db);
}

/* ------------------------------------------------------------------- drivers */

function sqliteDriver(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const returnsRows = (sql) => /^\s*(select|with|pragma)\b/i.test(sql) || /\breturning\b/i.test(sql);
  return {
    dialect: 'sqlite',
    query: async (sql, params) => {
      const stmt = raw.prepare(sql);
      if (returnsRows(sql)) {
        const rows = stmt.all(...params);
        return { rows, rowCount: rows.length };
      }
      return { rows: [], rowCount: Number(stmt.run(...params).changes) };
    },
    exec: async (sql) => { raw.exec(sql); },
    close: async () => { raw.close(); },
  };
}

async function postgresDriver(url) {
  const { default: pg } = await import('pg');

  // Neon's copy-paste string may carry channel_binding=require, which node-postgres does not use.
  // TLS and certificate checks are unaffected.
  let connectionString = url;
  let host = '';
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete('channel_binding');
    connectionString = parsed.toString();
    host = parsed.hostname;
  } catch { /* let pg report a malformed URL */ }
  const local = ['localhost', '127.0.0.1', '::1', ''].includes(host);

  const pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,      // hosted databases drop idle connections; do not hold on to them
    connectionTimeoutMillis: 15_000, // a sleeping database needs a moment to wake up
    ssl: local ? undefined : { rejectUnauthorized: true }, // an sslmode in the URL, if any, takes precedence
  });
  pool.on('error', (err) => console.error('Idle database connection dropped:', err.message));

  return {
    dialect: 'pg',
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
  };
}

/** Opens the database and makes sure the tables exist. `url` = Postgres; otherwise `file` = SQLite path or ':memory:'. */
export async function openDb({ url, file = ':memory:' } = {}) {
  const db = makeDb(url ? await postgresDriver(url) : sqliteDriver(file));
  await initSchema(db);
  return db;
}
