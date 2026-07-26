import type {
  CreateEncounterInput,
  Encounter,
  ListEncountersQuery,
} from '../domain/encounter.js';
import type { EncounterRepository } from '../repositories/encounter-repository.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { RunInTransaction } from '../lib/db.js';
import type { Actor } from '../plugins/auth.js';
import { NotFoundError } from '../lib/errors.js';

/** Per-request context services need for auditing. */
export interface RequestContext {
  actor: Actor;
  requestId: string;
}

export interface EncounterService {
  create(input: CreateEncounterInput, ctx: RequestContext): Promise<Encounter>;
  getById(encounterId: string, ctx: RequestContext): Promise<Encounter>;
  list(query: ListEncountersQuery, ctx: RequestContext): Promise<Encounter[]>;
}

export interface EncounterServiceDeps {
  encounters: EncounterRepository;
  audit: AuditRepository;
  runInTransaction: RunInTransaction;
}

/**
 * Business-logic boundary between routes (HTTP concerns) and repositories
 * (SQL). Owns the audit rules:
 * - writes: encounter + audit entry commit in ONE transaction — an
 *   encounter cannot exist without its trail record;
 * - reads: the audit entry is awaited BEFORE data is returned — no
 *   disclosure without a trail. A list event is recorded as one entry
 *   (query shape, not per-row) — trade-off documented in the README.
 */
export function makeEncounterService(deps: EncounterServiceDeps): EncounterService {
  const { encounters, audit, runInTransaction } = deps;

  return {
    async create(input, ctx) {
      return runInTransaction(async (q) => {
        const encounter = await encounters.insert(input, ctx.actor.providerId, q);
        await audit.insert(
          {
            actor: ctx.actor.providerId,
            action: 'encounter.create',
            resourceType: 'encounter',
            resourceId: encounter.encounterId,
            patientId: encounter.patientId,
            requestId: ctx.requestId,
          },
          q,
        );
        return encounter;
      });
    },

    async getById(encounterId, ctx) {
      const encounter = await encounters.findById(encounterId);
      // Generic public message: a 404 must not confirm or deny anything
      // about which encounter ids exist beyond what the caller may access.
      if (!encounter) throw new NotFoundError('encounter');

      await audit.insert({
        actor: ctx.actor.providerId,
        action: 'encounter.read',
        resourceType: 'encounter',
        resourceId: encounter.encounterId,
        patientId: encounter.patientId,
        requestId: ctx.requestId,
      });
      return encounter;
    },

    async list(query, ctx) {
      const items = await encounters.list(query);
      await audit.insert({
        actor: ctx.actor.providerId,
        action: 'encounter.list',
        resourceType: 'encounter',
        ...(query.patientId ? { patientId: query.patientId } : {}),
        requestId: ctx.requestId,
      });
      return items;
    },
  };
}
