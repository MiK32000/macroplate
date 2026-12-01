import { openDb } from '../server/db.js';
import { runSuite } from '../test-support/suite.js';

runSuite('SQLite', () => openDb({ file: ':memory:' }));
