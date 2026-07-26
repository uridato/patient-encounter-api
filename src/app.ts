import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildLoggerOptions } from './lib/logger.js';
import { registerErrorHandling } from './plugins/error-handling.js';

export interface BuildAppOptions {
  /** Capture stream for log output — used by tests to assert on logs. */
  logStream?: NodeJS.WritableStream;
}

/**
 * Builds the Fastify app without binding to a port, so tests can use
 * app.inject() against the exact same instance the server runs.
 */
export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: buildLoggerOptions(opts.logStream),
    // Random UUIDs (not the default counter) so request ids are usable as
    // correlation ids in the audit trail.
    genReqId: () => randomUUID(),
  });

  registerErrorHandling(app);

  app.get('/health', async () => ({ status: 'ok' }));

  return app;
}
