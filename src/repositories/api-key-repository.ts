import type { DbPool } from '../lib/db.js';
import type { Actor } from '../plugins/auth.js';

export interface ApiKeyRepository {
  findActorByKeyHash(keyHash: string): Promise<Actor | null>;
}

export function makeApiKeyRepository(pool: DbPool): ApiKeyRepository {
  return {
    async findActorByKeyHash(keyHash) {
      const { rows } = await pool.query<{ provider_id: string; name: string }>(
        'select provider_id, name from api_keys where key_hash = $1 and active',
        [keyHash],
      );
      const row = rows[0];
      return row ? { providerId: row.provider_id, keyName: row.name } : null;
    },
  };
}
