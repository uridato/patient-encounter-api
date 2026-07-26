import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  CreateEncounterSchema,
  EncounterIdSchema,
  ListEncountersQuerySchema,
} from '../domain/encounter.js';
import type { EncounterService, RequestContext } from '../services/encounter-service.js';

/** The auth hook guarantees actor is set on every non-public route. */
function ctxOf(req: FastifyRequest): RequestContext {
  return { actor: req.actor!, requestId: String(req.id) };
}

export function registerEncounterRoutes(
  app: FastifyInstance,
  encounterService: EncounterService,
): void {
  app.post('/encounters', async (req, reply) => {
    // Zod throws on invalid input; the central error handler maps it to a
    // 400 with field-level details.
    const input = CreateEncounterSchema.parse(req.body);
    const encounter = await encounterService.create(input, ctxOf(req));

    req.log.info(
      { encounterId: encounter.encounterId, encounterType: encounter.encounterType },
      'encounter created',
    );
    return reply.code(201).send(encounter);
  });

  app.get('/encounters/:encounterId', async (req) => {
    const { encounterId } = EncounterIdSchema.parse(req.params);
    const encounter = await encounterService.getById(encounterId, ctxOf(req));

    req.log.info({ encounterId }, 'encounter read');
    return encounter;
  });

  app.get('/encounters', async (req) => {
    const query = ListEncountersQuerySchema.parse(req.query);
    const items = await encounterService.list(query, ctxOf(req));

    // Filter values (patientId, dates) are PHI — log only shape and size.
    req.log.info(
      { resultCount: items.length, limit: query.limit, offset: query.offset },
      'encounters listed',
    );
    return { items, limit: query.limit, offset: query.offset };
  });
}
