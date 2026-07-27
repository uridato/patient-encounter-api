/**
 * Field-level data coloring — the single source of truth for what may
 * appear in logs (and, later, in scrubbed error output):
 *
 *   red   — PHI. Never logged, never echoed in errors.
 *   amber — free text or values that may *contain* PHI (e.g. a note where a
 *           clinician typed the patient's name). Treated as red by the
 *           logger; candidates for content scrubbing if they must surface.
 *   green — operational data, safe to log.
 *
 * Logging is whitelist-based: only green fields pass, unknown fields are
 * masked as [UNCLASSIFIED] so a missing entry here fails safe *and* visibly.
 *
 * Notes on choices:
 * - encounterDate is red: dates tied to an individual are HIPAA identifiers.
 * - encounterId is green: an opaque UUID that is meaningless without DB
 *   access; logs and audit need *some* stable handle to a resource.
 * - providerId identifies a clinician, not a patient — green (it is the
 *   audit actor).
 */
export type Classification = 'red' | 'amber' | 'green';

export const FIELD_CLASSIFICATIONS: Readonly<Record<string, Classification>> = {
  // red — PHI. Not every name below exists in the schema today: entries
  // like ssn/dob/patientName are ANTICIPATORY — they feed the derived pino
  // redact paths, so if such a key ever appears (nested in clinicalData,
  // on a future entity, in an object logged directly) it is caught by the
  // second net too, and reads [REDACTED] (known PHI) rather than
  // [UNCLASSIFIED] (registry omission) in logs.
  patientId: 'red',
  patientName: 'red',
  name: 'red',
  dob: 'red',
  dateOfBirth: 'red',
  ssn: 'red',
  email: 'red',
  phone: 'red',
  address: 'red',
  clinicalData: 'red',
  encounterDate: 'red',

  // amber — may contain PHI
  notes: 'amber',
  reason: 'amber',
  description: 'amber',

  // green — operational
  encounterId: 'green',
  providerId: 'green',
  encounterType: 'green',
  createdAt: 'green',
  updatedAt: 'green',
  createdBy: 'green',
  requestId: 'green',
  keyName: 'green',
  action: 'green',
  resourceType: 'green',
  resourceId: 'green',
  status: 'green',
  statusCode: 'green',
  method: 'green',
  path: 'green',
  limit: 'green',
  offset: 'green',
  occurredAt: 'green',
};

const toSnakeCase = (key: string): string =>
  key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Classify a field name; accepts camelCase or snake_case. Unknown → undefined. */
export function classify(key: string): Classification | undefined {
  if (key in FIELD_CLASSIFICATIONS) return FIELD_CLASSIFICATIONS[key];
  const camel = key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return FIELD_CLASSIFICATIONS[camel];
}

/**
 * pino `redact` paths for every non-green field (both casings, nested up to
 * two levels). Defence-in-depth only — the primary control is that non-green
 * data is never handed to the logger in the first place.
 */
export const REDACT_PATHS: readonly string[] = Object.entries(FIELD_CLASSIFICATIONS)
  .filter(([, c]) => c !== 'green')
  .flatMap(([key]) => [...new Set([key, toSnakeCase(key)])])
  .flatMap((key) => [key, `*.${key}`, `*.*.${key}`]);
