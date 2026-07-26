import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../app.js';
import { sha256Hex, type Actor } from '../plugins/auth.js';
import type { Encounter } from '../domain/encounter.js';
import type { EncounterRepository } from '../repositories/encounter-repository.js';

export const TEST_API_KEY = 'pek_test_0123456789abcdef';

export const TEST_ACTOR: Actor = { providerId: 'prov-test-1', keyName: 'test-key' };

/** In-memory EncounterRepository with the store exposed for assertions. */
export function makeInMemoryEncounterRepository(): EncounterRepository & {
  store: Map<string, Encounter>;
} {
  const store = new Map<string, Encounter>();
  return {
    store,
    async insert(input, createdBy) {
      const now = new Date().toISOString();
      const encounter: Encounter = {
        encounterId: randomUUID(),
        patientId: input.patientId,
        providerId: input.providerId,
        encounterDate: new Date(input.encounterDate).toISOString(),
        encounterType: input.encounterType,
        clinicalData: input.clinicalData,
        metadata: { createdAt: now, updatedAt: now, createdBy },
      };
      store.set(encounter.encounterId, encounter);
      return encounter;
    },

    async findById(encounterId) {
      return store.get(encounterId) ?? null;
    },

    async list(query) {
      return [...store.values()]
        .filter((e) => !query.patientId || e.patientId === query.patientId)
        .filter((e) => !query.providerId || e.providerId === query.providerId)
        .filter((e) => !query.from || e.encounterDate >= new Date(query.from).toISOString())
        .filter((e) => !query.to || e.encounterDate <= new Date(query.to).toISOString())
        .sort((a, b) => b.encounterDate.localeCompare(a.encounterDate))
        .slice(query.offset, query.offset + query.limit);
    },
  };
}

/**
 * In-memory AppDeps for unit tests: one known API key resolving to
 * TEST_ACTOR, everything else rejected; encounters held in a Map.
 */
export function makeTestDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const knownHash = sha256Hex(TEST_API_KEY);
  return {
    apiKeyLookup: async (hash) => (hash === knownHash ? TEST_ACTOR : null),
    encounterRepository: makeInMemoryEncounterRepository(),
    ...overrides,
  };
}
