import type { DbPool } from '../lib/db.js';
import type { CreateEncounterInput, Encounter } from '../domain/encounter.js';

export interface EncounterRepository {
  insert(input: CreateEncounterInput, createdBy: string): Promise<Encounter>;
}

interface EncounterRow {
  encounter_id: string;
  patient_id: string;
  provider_id: string;
  encounter_date: Date;
  encounter_type: string;
  clinical_data: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  created_by: string;
}

function toEncounter(row: EncounterRow): Encounter {
  return {
    encounterId: row.encounter_id,
    patientId: row.patient_id,
    providerId: row.provider_id,
    encounterDate: row.encounter_date.toISOString(),
    encounterType: row.encounter_type,
    clinicalData: row.clinical_data,
    metadata: {
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      createdBy: row.created_by,
    },
  };
}

export function makeEncounterRepository(pool: DbPool): EncounterRepository {
  return {
    async insert(input, createdBy) {
      const { rows } = await pool.query<EncounterRow>(
        `insert into encounters
           (patient_id, provider_id, encounter_date, encounter_type, clinical_data, created_by)
         values ($1, $2, $3, $4, $5, $6)
         returning *`,
        [
          input.patientId,
          input.providerId,
          input.encounterDate,
          input.encounterType,
          JSON.stringify(input.clinicalData),
          createdBy,
        ],
      );
      const row = rows[0];
      if (!row) throw new Error('insert returned no row');
      return toEncounter(row);
    },
  };
}
