import { buildApp } from './app.js';
import { createPool } from './lib/db.js';
import { makeApiKeyRepository } from './repositories/api-key-repository.js';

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
  },
});

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err, 'failed to start server');
  process.exit(1);
}
