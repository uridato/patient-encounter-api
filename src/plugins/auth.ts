import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { UnauthorizedError } from '../lib/errors.js';

/** The authenticated caller — becomes created_by / the audit actor. */
export interface Actor {
  providerId: string;
  keyName: string;
}

export type ApiKeyLookup = (keyHash: string) => Promise<Actor | null>;

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor | null;
  }
  interface FastifyContextConfig {
    /** Route opts out of authentication (health checks only). */
    public?: boolean;
  }
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Bearer API-key auth. Keys are looked up by SHA-256 hash — the plaintext
 * key is never stored and never logged (request headers are excluded by the
 * whitelist serializers). Missing, malformed, and unknown keys are all a
 * uniform 401 so callers can't probe which keys exist. 403 is reserved for
 * a future authorization layer (key scopes / roles) — documented in README.
 */
export function registerAuth(app: FastifyInstance, lookup: ApiKeyLookup): void {
  app.decorateRequest('actor', null);

  app.addHook('onRequest', async (req) => {
    if (req.routeOptions.config.public) return;

    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedError();
    }
    const key = header.slice('Bearer '.length).trim();
    if (key.length === 0) {
      throw new UnauthorizedError();
    }

    const actor = await lookup(sha256Hex(key));
    if (!actor) {
      throw new UnauthorizedError();
    }
    req.actor = actor;
  });
}
