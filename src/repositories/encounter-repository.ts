import type { DbPool, Queryable } from '../lib/db.js';
import { composeWhere, makeParams } from '../lib/sql.js';
import type {
  CreateEncounterInput,
  Encounter,
  ListEncountersQuery,
} from '../domain/encounter.js';

export interface EncounterRepository {
  /** Pass the transaction's Queryable to group with other writes. */
  insert(input: CreateEncounterInput, createdBy: string, q?: Queryable): Promise<Encounter>;
  findById(encounterId: string): Promise<Encounter | null>;
  list(query: ListEncountersQuery): Promise<Encounter[]>;
}

interface EncounterRow {
  encounter_id: string;
  patient_id: string;
  provider_id: string;
  encounter_date: Date;
  encounter_type: string;
  clinical_data: Record<string, unknown>;
  prescription_ids: string[];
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
    prescriptionIds: row.prescription_ids,
    metadata: {
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      createdBy: row.created_by,
    },
  };
}

export function makeEncounterRepository(pool: DbPool): EncounterRepository {
  return {
    async insert(input, createdBy, q = pool) {
      const { rows } = await q.query<EncounterRow>(
        `insert into encounters
           (patient_id, provider_id, encounter_date, encounter_type, clinical_data,
            prescription_ids, created_by)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning *`,
        [
          input.patientId,
          input.providerId,
          input.encounterDate,
          input.encounterType,
          JSON.stringify(input.clinicalData),
          input.prescriptionIds,
          createdBy,
        ],
      );
      const row = rows[0];
      if (!row) throw new Error('insert returned no row');
      return toEncounter(row);
    },

    async findById(encounterId) {
      const { rows } = await pool.query<EncounterRow>(
        'select * from encounters where encounter_id = $1',
        [encounterId],
      );
      return rows[0] ? toEncounter(rows[0]) : null;
    },

    async list(query) {
      const p = makeParams();
      const whereSql = composeWhere([
        query.patientId && `patient_id = ${p.bind(query.patientId)}`,
        query.providerId && `provider_id = ${p.bind(query.providerId)}`,
        query.prescriptionId && `${p.bind(query.prescriptionId)} = any(prescription_ids)`,
        query.from && `encounter_date >= ${p.bind(query.from)}`,
        query.to && `encounter_date <= ${p.bind(query.to)}`,
      ]);

      const { rows } = await pool.query<EncounterRow>(
        `select * from encounters ${whereSql}
         order by encounter_date desc, encounter_id
         limit ${p.bind(query.limit)} offset ${p.bind(query.offset)}`,
        p.values,
      );
      return rows.map(toEncounter);
    },
  };
}
