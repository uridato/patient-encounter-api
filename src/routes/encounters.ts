import type { FastifyInstance } from 'fastify';
import {
  CreateEncounterSchema,
  EncounterIdSchema,
  ListEncountersQuerySchema,
} from '../domain/encounter.js';
import type { EncounterService } from '../services/encounter-service.js';

export function registerEncounterRoutes(
  app: FastifyInstance,
  encounterService: EncounterService,
): void {
  app.post('/encounters', async (req, reply) => {
    // Zod throws on invalid input; the central error handler maps it to a
    // 400 with field-level details. req.actor is set by the auth hook.
    const input = CreateEncounterSchema.parse(req.body);
    const encounter = await encounterService.create(input, req.actor!);

    req.log.info(
      { encounterId: encounter.encounterId, encounterType: encounter.encounterType },
      'encounter created',
    );
    return reply.code(201).send(encounter);
  });

  app.get('/encounters/:encounterId', async (req) => {
    const { encounterId } = EncounterIdSchema.parse(req.params);
    const encounter = await encounterService.getById(encounterId, req.actor!);

    req.log.info({ encounterId }, 'encounter read');
    return encounter;
  });

  app.get('/encounters', async (req) => {
    const query = ListEncountersQuerySchema.parse(req.query);
    const items = await encounterService.list(query, req.actor!);

    // Filter values (patientId, dates) are PHI — log only shape and size.
    req.log.info({ resultCount: items.length, limit: query.limit, offset: query.offset }, 'encounters listed');
    return { items, limit: query.limit, offset: query.offset };
  });
}
