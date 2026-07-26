import type {
  CreatePrescriptionInput,
  ListPrescriptionsQuery,
  Prescription,
  UpdatePrescriptionInput,
} from '../domain/prescription.js';
import type { PrescriptionRepository } from '../repositories/prescription-repository.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { RunInTransaction } from '../lib/db.js';
import { NotFoundError } from '../lib/errors.js';
import type { RequestContext } from './encounter-service.js';

export interface PrescriptionService {
  create(input: CreatePrescriptionInput, ctx: RequestContext): Promise<Prescription>;
  getById(prescriptionId: string, ctx: RequestContext): Promise<Prescription>;
  list(query: ListPrescriptionsQuery, ctx: RequestContext): Promise<Prescription[]>;
  update(
    prescriptionId: string,
    patch: UpdatePrescriptionInput,
    ctx: RequestContext,
  ): Promise<Prescription>;
  delete(prescriptionId: string, ctx: RequestContext): Promise<void>;
}

export interface PrescriptionServiceDeps {
  prescriptions: PrescriptionRepository;
  audit: AuditRepository;
  runInTransaction: RunInTransaction;
}

/**
 * Audit policy (same rules as encounters): every write commits with its
 * trail entry in one transaction; every read/list is audited before data
 * is returned. Deletes audit the *deleted* row's patient linkage — the
 * trail must still answer "whose data was removed" after the row is gone.
 */
export function makePrescriptionService(deps: PrescriptionServiceDeps): PrescriptionService {
  const { prescriptions, audit, runInTransaction } = deps;

  return {
    async create(input, ctx) {
      return runInTransaction(async (q) => {
        const prescription = await prescriptions.insert(input, ctx.actor.providerId, q);
        await audit.insert(
          {
            actor: ctx.actor.providerId,
            action: 'prescription.create',
            resourceType: 'prescription',
            resourceId: prescription.prescriptionId,
            patientId: prescription.patientId,
            requestId: ctx.requestId,
          },
          q,
        );
        return prescription;
      });
    },

    async getById(prescriptionId, ctx) {
      const prescription = await prescriptions.findById(prescriptionId);
      if (!prescription) throw new NotFoundError('prescription');

      await audit.insert({
        actor: ctx.actor.providerId,
        action: 'prescription.read',
        resourceType: 'prescription',
        resourceId: prescription.prescriptionId,
        patientId: prescription.patientId,
        requestId: ctx.requestId,
      });
      return prescription;
    },

    async list(query, ctx) {
      const items = await prescriptions.list(query);
      await audit.insert({
        actor: ctx.actor.providerId,
        action: 'prescription.list',
        resourceType: 'prescription',
        ...(query.patientId ? { patientId: query.patientId } : {}),
        requestId: ctx.requestId,
      });
      return items;
    },

    async update(prescriptionId, patch, ctx) {
      return runInTransaction(async (q) => {
        const updated = await prescriptions.update(prescriptionId, patch, q);
        if (!updated) throw new NotFoundError('prescription');
        await audit.insert(
          {
            actor: ctx.actor.providerId,
            action: 'prescription.update',
            resourceType: 'prescription',
            resourceId: updated.prescriptionId,
            patientId: updated.patientId,
            requestId: ctx.requestId,
          },
          q,
        );
        return updated;
      });
    },

    async delete(prescriptionId, ctx) {
      await runInTransaction(async (q) => {
        const deleted = await prescriptions.delete(prescriptionId, q);
        if (!deleted) throw new NotFoundError('prescription');
        await audit.insert(
          {
            actor: ctx.actor.providerId,
            action: 'prescription.delete',
            resourceType: 'prescription',
            resourceId: deleted.prescriptionId,
            patientId: deleted.patientId,
            requestId: ctx.requestId,
          },
          q,
        );
      });
    },
  };
}
