import type {
  CreateEncounterInput,
  Encounter,
  ListEncountersQuery,
} from '../domain/encounter.js';
import type { EncounterRepository } from '../repositories/encounter-repository.js';
import type { Actor } from '../plugins/auth.js';
import { NotFoundError } from '../lib/errors.js';

export interface EncounterService {
  create(input: CreateEncounterInput, actor: Actor): Promise<Encounter>;
  getById(encounterId: string, actor: Actor): Promise<Encounter>;
  list(query: ListEncountersQuery, actor: Actor): Promise<Encounter[]>;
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

    async getById(encounterId, _actor) {
      const encounter = await encounters.findById(encounterId);
      // Generic public message: a 404 must not confirm or deny anything
      // about which encounter ids exist beyond what the caller may access.
      if (!encounter) throw new NotFoundError('encounter');
      return encounter;
    },

    async list(query, _actor) {
      return encounters.list(query);
    },
  };
}
