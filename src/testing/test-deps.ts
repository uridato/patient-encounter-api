import type { AppDeps } from '../app.js';
import { sha256Hex, type Actor } from '../plugins/auth.js';

export const TEST_API_KEY = 'pek_test_0123456789abcdef';

export const TEST_ACTOR: Actor = { providerId: 'prov-test-1', keyName: 'test-key' };

/**
 * In-memory AppDeps for unit tests: one known API key resolving to
 * TEST_ACTOR, everything else rejected.
 */
export function makeTestDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const knownHash = sha256Hex(TEST_API_KEY);
  return {
    apiKeyLookup: async (hash) => (hash === knownHash ? TEST_ACTOR : null),
    ...overrides,
  };
}
