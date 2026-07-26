import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { HttpError } from '../lib/errors.js';

/**
 * Central error mapping. Design rules:
 * - Zod issues go back to the caller (field path + message): actionable, and
 *   only ever echoed to the party that sent the data. They are NOT logged —
 *   received values may contain PHI.
 * - HttpError: status + publicMessage as-is.
 * - Fastify 4xx (malformed JSON, oversized payload): generic message. The
 *   raw parser error can quote the request body, so it must not surface.
 * - Everything else: generic 500 + requestId; full error logged server-side
 *   through the redacting logger (the requestId lets us correlate a user
 *   report with the log line).
 */

function sendZodError(err: ZodError, req: FastifyRequest, reply: FastifyReply) {
  req.log.info(
    { validationPaths: err.issues.map((i) => i.path.join('.')) },
    'request validation failed',
  );
  return reply.code(400).send({
    error: {
      code: 'validation_failed',
      message: 'Request validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      requestId: req.id,
    },
  });
}

function sendHttpError(err: HttpError, req: FastifyRequest, reply: FastifyReply) {
  req.log.info({ code: err.code, statusCode: err.statusCode }, 'request rejected');
  return reply.code(err.statusCode).send({
    error: { code: err.code, message: err.publicMessage, requestId: req.id },
  });
}

function sendFrameworkError(
  statusCode: number,
  code: unknown,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  req.log.info({ code, statusCode }, 'request rejected by framework');
  return reply.code(statusCode).send({
    error: { code: 'bad_request', message: 'Invalid request', requestId: req.id },
  });
}

function sendInternalError(err: unknown, req: FastifyRequest, reply: FastifyReply) {
  req.log.error(err, 'unhandled error');
  return reply.code(500).send({
    error: {
      code: 'internal_error',
      message: 'An internal error occurred',
      requestId: req.id,
    },
  });
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((req, reply) =>
    reply.code(404).send({
      error: { code: 'not_found', message: 'Resource not found', requestId: req.id },
    }),
  );

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) return sendZodError(err, req, reply);
    if (err instanceof HttpError) return sendHttpError(err, req, reply);

    const { statusCode, code } = err as { statusCode?: unknown; code?: unknown };
    if (typeof statusCode === 'number' && statusCode < 500) {
      return sendFrameworkError(statusCode, code, req, reply);
    }
    return sendInternalError(err, req, reply);
  });
}
