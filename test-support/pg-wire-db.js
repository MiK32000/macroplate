import net from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { openDb } from '../server/db.js';

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

/**
 * Runs Postgres behind a real TCP port and connects through the same code production uses
 * (openDb with a DATABASE_URL, i.e. the `pg` driver and its connection pool). This is the closest
 * thing to the hosted database that needs no account.
 */
export async function openPgWireDb() {
  const lite = await PGlite.create();
  const port = await freePort();
  const server = new PGLiteSocketServer({ db: lite, port, host: '127.0.0.1' });
  await server.start();

  // channel_binding=require is what Neon's copy-paste string often carries; the driver strips it.
  const db = await openDb({ url: `postgres://postgres:postgres@127.0.0.1:${port}/postgres?channel_binding=require` });

  // This stand-in server closes a connection after it reports an error, so the next query on that
  // pooled connection fails once with ECONNRESET and then recovers. Real Postgres does not do this,
  // so only the tests retry; the production driver deliberately does not (a blind retry of a write
  // could repeat it).
  for (const method of ['get', 'all', 'run']) {
    const original = db[method];
    db[method] = async (...args) => {
      try {
        return await original(...args);
      } catch (err) {
        if (err.code === 'ECONNRESET') return original(...args);
        throw err;
      }
    };
  }

  db.cleanup = async () => {
    await server.stop();
    await lite.close();
  };
  return db;
}
