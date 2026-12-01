import { PGlite } from '@electric-sql/pglite';
import { initSchema, makeDb } from '../server/db.js';

/**
 * A fresh, empty, in-process Postgres (PGlite is the real Postgres engine compiled to
 * WebAssembly). It lets the tests exercise the same SQL the hosted database will run,
 * without needing a Postgres server or an account anywhere.
 */
export async function openPgliteDb() {
  const lite = new PGlite();
  await lite.waitReady;
  const db = makeDb({
    dialect: 'pg',
    query: async (sql, params) => {
      const result = await lite.query(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    exec: (sql) => lite.exec(sql),
    close: () => lite.close(),
  });
  await initSchema(db);
  return db;
}
