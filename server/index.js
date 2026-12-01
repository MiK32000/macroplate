import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from './app.js';
import { openDb } from './db.js';
import { loadPepper } from './security.js';

const lan = process.argv.includes('--lan');
const host = process.env.HOST ?? (lan ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT ?? 3000);

// The database and the e-mail hashing secret live side by side. On a host with a persistent
// disk, point DB_FILE at it (e.g. /var/data/macroplate.db) and both survive restarts.
const dbFile = process.env.DB_FILE ?? path.join(ROOT, 'data', 'macroplate.db');
const db = openDb(dbFile);
const pepper = loadPepper(path.dirname(dbFile));
const app = createApp({ db, pepper, cookieSecure: process.env.COOKIE_SECURE === '1' });

app.listen(port, host, () => {
  console.log(`MacroPlate running at http://localhost:${port}`);
  if (host === '0.0.0.0') {
    for (const addrs of Object.values(os.networkInterfaces())) {
      for (const a of addrs ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  on your phone (same Wi-Fi): http://${a.address}:${port}`);
      }
    }
  } else {
    console.log('  (local only - run "npm run start:lan" to open it to phones on your Wi-Fi)');
  }
});
