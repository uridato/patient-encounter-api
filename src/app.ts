import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildLoggerOptions } from './lib/logger.js';
import { registerErrorHandling } from './plugins/error-handling.js';
import { registerAuth, type ApiKeyLookup } from './plugins/auth.js';

/**
 * Injectable dependencies. Production wiring (server.ts) builds these from
 * the real Postgres pool; tests substitute in-memory fakes.
 */
export interface AppDeps {
  apiKeyLookup: ApiKeyLookup;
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

  return app;
}
