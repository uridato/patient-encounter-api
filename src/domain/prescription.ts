import { z } from 'zod';

/**
 * FHIR MedicationRequest.status, pragmatic subset (same values-in-code
 * policy as every value-set — see README "Design decisions").
 */
export const PRESCRIPTION_STATUSES = [
  'active',
  'on-hold',
  'completed',
  'stopped',
  'cancelled',
] as const;

export type PrescriptionStatus = (typeof PRESCRIPTION_STATUSES)[number];

export const CreatePrescriptionSchema = z.object({
  patientId: z.string().min(1).max(64),
  providerId: z.string().min(1).max(64),
  medicationCode: z.string().min(1).max(32), // RxNorm code
  medicationDisplay: z.string().min(1).max(256),
  status: z.enum(PRESCRIPTION_STATUSES).default('active'),
  dosageText: z.string().max(1024).default(''),
  refillsAllowed: z.coerce.number().int().min(0).max(99).default(0),
  authoredOn: z.iso.datetime({ offset: true }),
});

export type CreatePrescriptionInput = z.infer<typeof CreatePrescriptionSchema>;

/** Partial update; at least one updatable field must be present. */
export const UpdatePrescriptionSchema = z
  .object({
    status: z.enum(PRESCRIPTION_STATUSES).optional(),
    dosageText: z.string().max(1024).optional(),
    refillsAllowed: z.coerce.number().int().min(0).max(99).optional(),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), {
    message: 'at least one of status, dosageText, refillsAllowed is required',
  });

export type UpdatePrescriptionInput = z.infer<typeof UpdatePrescriptionSchema>;

export const PrescriptionIdSchema = z.object({
  prescriptionId: z.uuid(),
});

export const ListPrescriptionsQuerySchema = z.object({
  patientId: z.string().min(1).max(64).optional(),
  providerId: z.string().min(1).max(64).optional(),
  status: z.enum(PRESCRIPTION_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListPrescriptionsQuery = z.infer<typeof ListPrescriptionsQuerySchema>;

export interface Prescription {
  prescriptionId: string;
  patientId: string;
  providerId: string;
  medicationCode: string;
  medicationDisplay: string;
  status: string;
  dosageText: string;
  refillsAllowed: number;
  authoredOn: string; // ISO 8601
  metadata: {
    createdAt: string;
    updatedAt: string;
    createdBy: string;
  };
}
