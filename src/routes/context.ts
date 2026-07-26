import type { FastifyRequest } from 'fastify';
import type { RequestContext } from '../services/encounter-service.js';

/** The auth hook guarantees actor is set on every non-public route. */
export function ctxOf(req: FastifyRequest): RequestContext {
  return { actor: req.actor!, requestId: String(req.id) };
}
