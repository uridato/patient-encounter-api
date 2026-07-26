import type { DbPool, Queryable } from '../lib/db.js';
import { composeWhere, makeParams } from '../lib/sql.js';
import type {
  CreatePrescriptionInput,
  ListPrescriptionsQuery,
  Prescription,
  UpdatePrescriptionInput,
} from '../domain/prescription.js';

export interface PrescriptionRepository {
  insert(input: CreatePrescriptionInput, createdBy: string, q?: Queryable): Promise<Prescription>;
  findById(prescriptionId: string): Promise<Prescription | null>;
  list(query: ListPrescriptionsQuery): Promise<Prescription[]>;
  /** Returns the updated row, or null if the id does not exist. */
  update(
    prescriptionId: string,
    patch: UpdatePrescriptionInput,
    q?: Queryable,
  ): Promise<Prescription | null>;
  /** Returns the deleted row (for audit linkage), or null if absent. */
  delete(prescriptionId: string, q?: Queryable): Promise<Prescription | null>;
}

interface PrescriptionRow {
  prescription_id: string;
  patient_id: string;
  provider_id: string;
  medication_code: string;
  medication_display: string;
  status: string;
  dosage_text: string;
  refills_allowed: number;
  authored_on: Date;
  created_at: Date;
  updated_at: Date;
  created_by: string;
}

function toPrescription(row: PrescriptionRow): Prescription {
  return {
    prescriptionId: row.prescription_id,
    patientId: row.patient_id,
    providerId: row.provider_id,
    medicationCode: row.medication_code,
    medicationDisplay: row.medication_display,
    status: row.status,
    dosageText: row.dosage_text,
    refillsAllowed: row.refills_allowed,
    authoredOn: row.authored_on.toISOString(),
    metadata: {
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      createdBy: row.created_by,
    },
  };
}

export function makePrescriptionRepository(pool: DbPool): PrescriptionRepository {
  return {
    async insert(input, createdBy, q = pool) {
      const { rows } = await q.query<PrescriptionRow>(
        `insert into prescriptions
           (patient_id, provider_id, medication_code, medication_display,
            status, dosage_text, refills_allowed, authored_on, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         returning *`,
        [
          input.patientId,
          input.providerId,
          input.medicationCode,
          input.medicationDisplay,
          input.status,
          input.dosageText,
          input.refillsAllowed,
          input.authoredOn,
          createdBy,
        ],
      );
      const row = rows[0];
      if (!row) throw new Error('insert returned no row');
      return toPrescription(row);
    },

    async findById(prescriptionId) {
      const { rows } = await pool.query<PrescriptionRow>(
        'select * from prescriptions where prescription_id = $1',
        [prescriptionId],
      );
      return rows[0] ? toPrescription(rows[0]) : null;
    },

    async list(query) {
      const p = makeParams();
      const whereSql = composeWhere([
        query.patientId && `patient_id = ${p.bind(query.patientId)}`,
        query.providerId && `provider_id = ${p.bind(query.providerId)}`,
        query.status && `status = ${p.bind(query.status)}`,
      ]);

      const { rows } = await pool.query<PrescriptionRow>(
        `select * from prescriptions ${whereSql}
         order by authored_on desc, prescription_id
         limit ${p.bind(query.limit)} offset ${p.bind(query.offset)}`,
        p.values,
      );
      return rows.map(toPrescription);
    },

    async update(prescriptionId, patch, q = pool) {
      const p = makeParams();
      const sets = [
        patch.status !== undefined && `status = ${p.bind(patch.status)}`,
        patch.dosageText !== undefined && `dosage_text = ${p.bind(patch.dosageText)}`,
        patch.refillsAllowed !== undefined && `refills_allowed = ${p.bind(patch.refillsAllowed)}`,
        'updated_at = now()',
      ].filter((s): s is string => Boolean(s));

      const { rows } = await q.query<PrescriptionRow>(
        `update prescriptions set ${sets.join(', ')}
         where prescription_id = ${p.bind(prescriptionId)}
         returning *`,
        p.values,
      );
      return rows[0] ? toPrescription(rows[0]) : null;
    },

    async delete(prescriptionId, q = pool) {
      const { rows } = await q.query<PrescriptionRow>(
        'delete from prescriptions where prescription_id = $1 returning *',
        [prescriptionId],
      );
      return rows[0] ? toPrescription(rows[0]) : null;
    },
  };
}
