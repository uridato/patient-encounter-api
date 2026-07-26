import type { FastifyInstance } from 'fastify';
import {
  CreatePrescriptionSchema,
  ListPrescriptionsQuerySchema,
  PrescriptionIdSchema,
  UpdatePrescriptionSchema,
} from '../domain/prescription.js';
import type { PrescriptionService } from '../services/prescription-service.js';
import { ctxOf } from './context.js';

export function registerPrescriptionRoutes(
  app: FastifyInstance,
  prescriptionService: PrescriptionService,
): void {
  app.post('/prescriptions', async (req, reply) => {
    const input = CreatePrescriptionSchema.parse(req.body);
    const prescription = await prescriptionService.create(input, ctxOf(req));

    req.log.info(
      { prescriptionId: prescription.prescriptionId, status: prescription.status },
      'prescription created',
    );
    return reply.code(201).send(prescription);
  });

  app.get('/prescriptions/:prescriptionId', async (req) => {
    const { prescriptionId } = PrescriptionIdSchema.parse(req.params);
    const prescription = await prescriptionService.getById(prescriptionId, ctxOf(req));

    req.log.info({ prescriptionId }, 'prescription read');
    return prescription;
  });

  app.get('/prescriptions', async (req) => {
    const query = ListPrescriptionsQuerySchema.parse(req.query);
    const items = await prescriptionService.list(query, ctxOf(req));

    // Filter values (patientId) are PHI — log only shape and size.
    req.log.info(
      { resultCount: items.length, limit: query.limit, offset: query.offset },
      'prescriptions listed',
    );
    return { items, limit: query.limit, offset: query.offset };
  });

  app.patch('/prescriptions/:prescriptionId', async (req) => {
    const { prescriptionId } = PrescriptionIdSchema.parse(req.params);
    const patch = UpdatePrescriptionSchema.parse(req.body);
    const prescription = await prescriptionService.update(prescriptionId, patch, ctxOf(req));

    req.log.info({ prescriptionId, status: prescription.status }, 'prescription updated');
    return prescription;
  });

  app.delete('/prescriptions/:prescriptionId', async (req, reply) => {
    const { prescriptionId } = PrescriptionIdSchema.parse(req.params);
    await prescriptionService.delete(prescriptionId, ctxOf(req));

    req.log.info({ prescriptionId }, 'prescription deleted');
    return reply.code(204).send();
  });
}
