import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * The app talks to one tiny async interface, whichever database is underneath:
 *
 *   - DATABASE_URL set  -> hosted Postgres (e.g. Neon), used in production
 *   - otherwise         -> a local SQLite file, used on your own machine and in quick tests
 *
 *   db.get(sql, params)  -> first row or undefined
 *   db.all(sql, params)  -> array of rows
 *   db.run(sql, params)  -> { changes }
 *   db.exec(sql)         -> run one or more statements, no parameters
 *
 * SQL is written once with "?" placeholders and plain syntax both databases accept
 * (INSERT ... RETURNING id, ON CONFLICT ... DO UPDATE). Only the table definitions differ.
 *
 * Privacy note: `users` never stores the plain email address or the plain password - only an
 * HMAC of the email (for lookup) and a bcrypt hash of the password. Every other table is keyed
 * by user_id and is always queried with the id of the signed-in user.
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
  const NUM = pg ? 'DOUBLE PRECISION' : 'REAL';
  return `
    CREATE TABLE IF NOT EXISTS users (
      id            ${ID},
      email_hash    TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name  TEXT NOT NULL,
      created_at    ${TIME} NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at ${TIME} NOT NULL,
      expires_at ${TIME} NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS food_logs (
      id         ${ID},
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      category   TEXT NOT NULL,
      color      TEXT,
      variant    TEXT,
      grams      ${NUM} NOT NULL,
      calories   ${NUM} NOT NULL,
      protein    ${NUM} NOT NULL,
      carbs      ${NUM} NOT NULL,
      fat        ${NUM} NOT NULL,
      eaten_at   ${TIME} NOT NULL,
      created_at ${TIME} NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_food_user_time ON food_logs(user_id, eaten_at);

    CREATE TABLE IF NOT EXISTS planned_meals (
      id           ${ID},
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      scheduled_at ${TIME} NOT NULL,
      items        TEXT NOT NULL,
      created_at   ${TIME} NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_meals_user_time ON planned_meals(user_id, scheduled_at);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data       TEXT NOT NULL,
      updated_at ${TIME} NOT NULL
    );
  `;
}

export const initSchema = (db) => db.exec(schema(db.dialect));

/* ------------------------------------------------------------------- drivers */

function sqliteDriver(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const returnsRows = (sql) => /^\s*(select|with)\b/i.test(sql) || /\breturning\b/i.test(sql);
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
