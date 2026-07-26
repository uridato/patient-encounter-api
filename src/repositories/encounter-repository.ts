import type { DbPool, Queryable } from '../lib/db.js';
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
    async insert(input, createdBy, q = pool) {
      const { rows } = await q.query<EncounterRow>(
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

    async findById(encounterId) {
      const { rows } = await pool.query<EncounterRow>(
        'select * from encounters where encounter_id = $1',
        [encounterId],
      );
      return rows[0] ? toEncounter(rows[0]) : null;
    },

    async list(query) {
      // Filters compose as AND; every value is a bind parameter.
      const where: string[] = [];
      const params: unknown[] = [];
      const bind = (value: unknown): string => {
        params.push(value);
        return `$${params.length}`;
      };

      if (query.patientId) where.push(`patient_id = ${bind(query.patientId)}`);
      if (query.providerId) where.push(`provider_id = ${bind(query.providerId)}`);
      if (query.from) where.push(`encounter_date >= ${bind(query.from)}`);
      if (query.to) where.push(`encounter_date <= ${bind(query.to)}`);

      const whereSql = where.length > 0 ? `where ${where.join(' and ')}` : '';
      const { rows } = await pool.query<EncounterRow>(
        `select * from encounters ${whereSql}
         order by encounter_date desc, encounter_id
         limit ${bind(query.limit)} offset ${bind(query.offset)}`,
        params,
      );
      return rows.map(toEncounter);
    },
  };
}
