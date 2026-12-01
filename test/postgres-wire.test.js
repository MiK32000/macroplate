import { openPgWireDb } from '../test-support/pg-wire-db.js';
import { runSuite } from '../test-support/suite.js';

runSuite('Postgres over the network (the production pg driver)', openPgWireDb);
