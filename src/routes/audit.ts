import type { FastifyInstance } from 'fastify';
import { ListAuditQuerySchema } from '../domain/audit.js';
import type { AuditService } from '../services/audit-service.js';

export function registerAuditRoutes(app: FastifyInstance, auditService: AuditService): void {
  app.get('/audit/encounters', async (req) => {
    const query = ListAuditQuerySchema.parse(req.query);
    const items = await auditService.list(query, { actor: req.actor!, requestId: String(req.id) });

    req.log.info({ resultCount: items.length, limit: query.limit, offset: query.offset }, 'audit trail read');
    return { items, limit: query.limit, offset: query.offset };
  });
}
