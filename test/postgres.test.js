import { openPgliteDb } from '../test-support/pglite-db.js';
import { runSuite } from '../test-support/suite.js';

runSuite('Postgres (PGlite)', openPgliteDb);
