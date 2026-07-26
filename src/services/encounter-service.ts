import type { CreateEncounterInput, Encounter } from '../domain/encounter.js';
import type { EncounterRepository } from '../repositories/encounter-repository.js';
import type { Actor } from '../plugins/auth.js';

export interface EncounterService {
  create(input: CreateEncounterInput, actor: Actor): Promise<Encounter>;
}

/**
 * Business-logic boundary between routes (HTTP concerns) and repositories
 * (SQL). Thin today; this is where audit-trail writes join the same
 * transaction in T9, and where authorization rules (which providers may
 * see which patients) would live in production.
 */
export function makeEncounterService(encounters: EncounterRepository): EncounterService {
  return {
    async create(input, actor) {
      return encounters.insert(input, actor.providerId);
    },
  };
}
