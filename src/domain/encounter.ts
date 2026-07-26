import { z } from 'zod';

/**
 * Domain value-sets (this one, and any added later) are enforced at the API
 * boundary, not as DB enums/CHECK constraints — a deliberate codebase-wide
 * trade-off: vocabulary evolves in code without migrations, at the cost of
 * the DB not defending itself against writers that bypass the API.
 * See README "Design decisions".
 */
export const ENCOUNTER_TYPES = [
  'initial_assessment',
  'follow_up',
  'treatment_session',
  'medication_review',
] as const;

export type EncounterType = (typeof ENCOUNTER_TYPES)[number];

/**
 * clinicalData is a flexible JSON object by design (notes, observations,
 * assessments vary per encounter type). Validation here is structural
 * (object, bounded size via the app-level body limit); per-type shape
 * validation is a documented extension point.
 */
export const CreateEncounterSchema = z.object({
  patientId: z.string().min(1).max(64),
  providerId: z.string().min(1).max(64),
  encounterDate: z.iso.datetime({ offset: true }),
  encounterType: z.enum(ENCOUNTER_TYPES),
  clinicalData: z.record(z.string(), z.unknown()).default({}),
  /** Prescriptions written/reviewed in this encounter (see migration 003). */
  prescriptionIds: z.array(z.uuid()).max(50).default([]),
});

export type CreateEncounterInput = z.infer<typeof CreateEncounterSchema>;

export const EncounterIdSchema = z.object({
  encounterId: z.uuid(),
});

/**
 * List filters. limit is capped low enough that a single response can't
 * become a bulk PHI export; offset pagination is fine at this scale
 * (keyset pagination is the documented production path).
 */
export const ListEncountersQuerySchema = z.object({
  patientId: z.string().min(1).max(64).optional(),
  providerId: z.string().min(1).max(64).optional(),
  prescriptionId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListEncountersQuery = z.infer<typeof ListEncountersQuerySchema>;

export interface Encounter {
  encounterId: string;
  patientId: string;
  providerId: string;
  encounterDate: string; // ISO 8601
  encounterType: string;
  clinicalData: Record<string, unknown>;
  prescriptionIds: string[];
  metadata: {
    createdAt: string;
    updatedAt: string;
    createdBy: string;
  };
}
