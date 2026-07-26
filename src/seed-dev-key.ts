import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadDotEnv } from './lib/env.js';
import { createPool } from './lib/db.js';
import { sha256Hex } from './plugins/auth.js';

loadDotEnv();

/**
 * Dev/demo tool: generates an API key, stores its hash, prints the
 * plaintext key ONCE. There is no way to recover it afterwards.
 *
 *   npm run seed:dev-key                 # defaults
 *   npm run seed:dev-key -- --provider prov-42 --name reviewer
 */
const { values } = parseArgs({
  options: {
    provider: { type: 'string', default: 'prov-dev-1' },
    name: { type: 'string', default: 'dev-key' },
  },
});

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const key = `pek_${randomBytes(24).toString('hex')}`;
const pool = createPool(connectionString);

try {
  await pool.query(
    'insert into api_keys (key_hash, name, provider_id) values ($1, $2, $3)',
    [sha256Hex(key), values.name, values.provider],
  );
  console.log(`API key created for provider "${values.provider}" (name: "${values.name}"):`);
  console.log();
  console.log(`  ${key}`);
  console.log();
  console.log('Store it now — only its hash is kept in the database.');
} finally {
  await pool.end();
}
