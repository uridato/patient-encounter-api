import type { DbPool, Queryable } from '../lib/db.js';
import type { AuditRecord, ListAuditQuery, NewAuditEntry } from '../domain/audit.js';

export interface AuditRepository {
  /** Pass the transaction's Queryable to make the entry atomic with a write. */
  insert(entry: NewAuditEntry, q?: Queryable): Promise<void>;
  list(query: ListAuditQuery): Promise<AuditRecord[]>;
}

interface AuditRow {
  id: string; // bigint comes back as string
  actor: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  patient_id: string | null;
  request_id: string;
  occurred_at: Date;
}

function toRecord(row: AuditRow): AuditRecord {
  return {
    id: Number(row.id),
    actor: row.actor,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    patientId: row.patient_id,
    requestId: row.request_id,
    occurredAt: row.occurred_at.toISOString(),
  };
}

export function makeAuditRepository(pool: DbPool): AuditRepository {
  return {
    async insert(entry, q = pool) {
      await q.query(
        `insert into audit_log (actor, action, resource_type, resource_id, patient_id, request_id)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          entry.actor,
          entry.action,
          entry.resourceType,
          entry.resourceId ?? null,
          entry.patientId ?? null,
          entry.requestId,
        ],
      );
    },

    async list(query) {
      const where: string[] = [];
      const params: unknown[] = [];
      const bind = (value: unknown): string => {
        params.push(value);
        return `$${params.length}`;
      };

      if (query.from) where.push(`occurred_at >= ${bind(query.from)}`);
      if (query.to) where.push(`occurred_at <= ${bind(query.to)}`);

      const whereSql = where.length > 0 ? `where ${where.join(' and ')}` : '';
      const { rows } = await pool.query<AuditRow>(
        `select * from audit_log ${whereSql}
         order by occurred_at desc, id desc
         limit ${bind(query.limit)} offset ${bind(query.offset)}`,
        params,
      );
      return rows.map(toRecord);
    },
  };
}
