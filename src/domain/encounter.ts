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
});

export type CreateEncounterInput = z.infer<typeof CreateEncounterSchema>;

export interface Encounter {
  encounterId: string;
  patientId: string;
  providerId: string;
  encounterDate: string; // ISO 8601
  encounterType: string;
  clinicalData: Record<string, unknown>;
  metadata: {
    createdAt: string;
    updatedAt: string;
    createdBy: string;
  };
}
