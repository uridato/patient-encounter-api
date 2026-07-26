import type { FastifyInstance } from 'fastify';
import { CreateEncounterSchema } from '../domain/encounter.js';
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
}
