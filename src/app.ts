import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildLoggerOptions } from './lib/logger.js';
import { registerErrorHandling } from './plugins/error-handling.js';
import { registerAuth, type ApiKeyLookup } from './plugins/auth.js';
import { registerEncounterRoutes } from './routes/encounters.js';
import { registerPrescriptionRoutes } from './routes/prescriptions.js';
import { registerAuditRoutes } from './routes/audit.js';
import { makeEncounterService } from './services/encounter-service.js';
import { makePrescriptionService } from './services/prescription-service.js';
import { makeAuditService } from './services/audit-service.js';
import type { EncounterRepository } from './repositories/encounter-repository.js';
import type { PrescriptionRepository } from './repositories/prescription-repository.js';
import type { AuditRepository } from './repositories/audit-repository.js';
import type { RunInTransaction } from './lib/db.js';

/**
 * Injectable dependencies (repositories + lookups). Production wiring
 * (server.ts) builds these from the real Postgres pool; tests substitute
 * in-memory fakes. Services are constructed here so tests exercise the
 * real business logic over fake storage.
 */
export interface AppDeps {
  apiKeyLookup: ApiKeyLookup;
  encounterRepository: EncounterRepository;
  prescriptionRepository: PrescriptionRepository;
  auditRepository: AuditRepository;
  runInTransaction: RunInTransaction;
}

export interface BuildAppOptions {
  deps: AppDeps;
  /** Capture stream for log output — used by tests to assert on logs. */
  logStream?: NodeJS.WritableStream;
}

/**
 * Builds the Fastify app without binding to a port, so tests can use
 * app.inject() against the exact same instance the server runs.
 */
export function buildApp(opts: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: buildLoggerOptions(opts.logStream),
    // Random UUIDs (not the default counter) so request ids are usable as
    // correlation ids in the audit trail.
    genReqId: () => randomUUID(),
  });

  registerErrorHandling(app);
  registerAuth(app, opts.deps.apiKeyLookup);

  app.get('/health', { config: { public: true } }, async () => ({ status: 'ok' }));

  // Lets an API consumer verify their key; returns only green-classified data.
  app.get('/whoami', async (req) => ({ actor: req.actor }));

  registerEncounterRoutes(
    app,
    makeEncounterService({
      encounters: opts.deps.encounterRepository,
      audit: opts.deps.auditRepository,
      runInTransaction: opts.deps.runInTransaction,
    }),
  );
  registerPrescriptionRoutes(
    app,
    makePrescriptionService({
      prescriptions: opts.deps.prescriptionRepository,
      audit: opts.deps.auditRepository,
      runInTransaction: opts.deps.runInTransaction,
    }),
  );
  registerAuditRoutes(app, makeAuditService(opts.deps.auditRepository));

  return app;
}
