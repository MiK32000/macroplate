import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from './app.js';
import { openDb } from './db.js';
import { loadPepper } from './security.js';

const lan = process.argv.includes('--lan');
const host = process.env.HOST ?? (lan ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT ?? 3000);

// Where the data lives:
//   DATABASE_URL set -> hosted Postgres (production). EMAIL_PEPPER must be set too, because the
//                       server's own disk is temporary there and a regenerated secret would lock
//                       everybody out.
//   otherwise        -> a SQLite file next to the e-mail secret (your own machine).
const databaseUrl = process.env.DATABASE_URL;
let db;
let secretsDir = path.join(ROOT, 'data');
if (databaseUrl) {
  if (!process.env.EMAIL_PEPPER) {
    throw new Error('DATABASE_URL is set but EMAIL_PEPPER is not. Set EMAIL_PEPPER to a long random value and keep it: it is needed to recognise returning users.');
  }
  db = await openDb({ url: databaseUrl });
  console.log('database: hosted Postgres');
} else {
  const dbFile = process.env.DB_FILE ?? path.join(ROOT, 'data', 'macroplate.db');
  secretsDir = path.dirname(dbFile);
  db = await openDb({ file: dbFile });
  console.log(`database: SQLite file ${dbFile}`);
  if (process.env.RENDER) {
    console.warn('WARNING: no DATABASE_URL, so data is kept on this server\'s temporary disk and will be lost on restart or redeploy.');
  }
}
if (!process.env.FDC_API_KEY) {
  console.warn('Food lookup is using the shared USDA DEMO_KEY (a few requests per hour). Get a free key at https://fdc.nal.usda.gov/api-key-signup and set FDC_API_KEY.');
}
const pepper = loadPepper(secretsDir);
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
