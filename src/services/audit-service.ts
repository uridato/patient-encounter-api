import type { AuditRecord, ListAuditQuery } from '../domain/audit.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { RequestContext } from './encounter-service.js';

export interface AuditService {
  list(query: ListAuditQuery, ctx: RequestContext): Promise<AuditRecord[]>;
}

/**
 * The audit trail contains patient ids, so it is itself a red container —
 * reading it is a disclosure and gets its own trail entry (audit.read).
 */
export function makeAuditService(audit: AuditRepository): AuditService {
  return {
    async list(query, ctx) {
      const records = await audit.list(query);
      await audit.insert({
        actor: ctx.actor.providerId,
        action: 'audit.read',
        resourceType: 'audit_log',
        requestId: ctx.requestId,
      });
      return records;
    },
  };
}
