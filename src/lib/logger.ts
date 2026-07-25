import type { FastifyServerOptions } from 'fastify';
import { classify, REDACT_PATHS } from './data-classification.js';

export const REDACTED = '[REDACTED]';
export const UNCLASSIFIED = '[UNCLASSIFIED]';

/**
 * Returns a copy of `input` that is safe to log: green fields pass through,
 * red/amber are masked, and fields missing from the classification registry
 * are masked as [UNCLASSIFIED] — fail safe, but visibly, so the registry
 * gets updated instead of data silently disappearing.
 */
export function safeLogPayload(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const color = classify(key);
    if (color === 'green') {
      out[key] =
        value !== null && typeof value === 'object' && !Array.isArray(value)
          ? safeLogPayload(value as Record<string, unknown>)
          : value;
    } else {
      out[key] = color === undefined ? UNCLASSIFIED : REDACTED;
    }
  }
  return out;
}

interface SerializableRequest {
  method: string;
  url: string;
  id: unknown;
}

interface SerializableReply {
  statusCode: number;
}

/**
 * Whitelist request serializer. Deliberately NOT the fastify default:
 * - query string is stripped from the url (filters like ?patientId=... are PHI)
 * - no headers, no remote address, no hostname
 */
function reqSerializer(req: SerializableRequest) {
  return {
    method: req.method,
    path: req.url.split('?')[0],
    requestId: req.id,
  };
}

function resSerializer(reply: SerializableReply) {
  return { statusCode: reply.statusCode };
}

/**
 * Fastify logger options (fastify instantiates pino from these). `stream`
 * is injectable so tests can capture and assert on the exact log output.
 */
export function buildLoggerOptions(
  stream?: NodeJS.WritableStream,
): NonNullable<FastifyServerOptions['logger']> {
  return {
    level: process.env.LOG_LEVEL ?? 'info',
    redact: { paths: [...REDACT_PATHS], censor: REDACTED },
    serializers: {
      req: reqSerializer,
      res: resSerializer,
    },
    ...(stream ? { stream } : {}),
  };
}
