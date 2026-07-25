import Fastify, { type FastifyInstance } from 'fastify';

/**
 * Builds the Fastify app without binding to a port, so tests can use
 * app.inject() against the exact same instance the server runs.
 */
export function buildApp(): FastifyInstance {
  const app = Fastify({
    // Logger is replaced by the PHI-safe logger in T4; disabled until then
    // so no unredacted request data is ever emitted, even in dev.
    logger: false,
  });

  app.get('/health', async () => ({ status: 'ok' }));

  return app;
}
