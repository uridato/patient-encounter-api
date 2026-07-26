import { loadDotEnv } from './lib/env.js';
import { buildApp } from './app.js';
import { createPool, makeRunInTransaction } from './lib/db.js';

loadDotEnv();
import { makeApiKeyRepository } from './repositories/api-key-repository.js';
import { makeEncounterRepository } from './repositories/encounter-repository.js';
import { makePrescriptionRepository } from './repositories/prescription-repository.js';
import { makeAuditRepository } from './repositories/audit-repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

const pool = createPool(databaseUrl);
const apiKeys = makeApiKeyRepository(pool);

const app = buildApp({
  deps: {
    apiKeyLookup: (hash) => apiKeys.findActorByKeyHash(hash),
    encounterRepository: makeEncounterRepository(pool),
    prescriptionRepository: makePrescriptionRepository(pool),
    auditRepository: makeAuditRepository(pool),
    runInTransaction: makeRunInTransaction(pool),
  },
});

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err, 'failed to start server');
  process.exit(1);
}
