import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, type AppDeps } from '../../src/app.js';
import { createPool, makeRunInTransaction, type DbPool } from '../../src/lib/db.js';
import { makeApiKeyRepository } from '../../src/repositories/api-key-repository.js';
import { makeEncounterRepository } from '../../src/repositories/encounter-repository.js';
import { makePrescriptionRepository } from '../../src/repositories/prescription-repository.js';
import { makeAuditRepository, type AuditRepository } from '../../src/repositories/audit-repository.js';
import { sha256Hex } from '../../src/plugins/auth.js';

const API_KEY = 'pek_integration_test_key';
const AUTH_HEADER = { authorization: `Bearer ${API_KEY}` };

const VALID_BODY = {
  patientId: 'P-int-1',
  providerId: 'prov-int',
  encounterDate: '2026-07-20T14:30:00Z',
  encounterType: 'initial_assessment',
  clinicalData: { notes: 'integration note', phq9Score: 11 },
};

let pool: DbPool;

function realDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const apiKeys = makeApiKeyRepository(pool);
  return {
    apiKeyLookup: (hash) => apiKeys.findActorByKeyHash(hash),
    encounterRepository: makeEncounterRepository(pool),
    prescriptionRepository: makePrescriptionRepository(pool),
    auditRepository: makeAuditRepository(pool),
    runInTransaction: makeRunInTransaction(pool),
    ...overrides,
  };
}

beforeAll(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL not set — run via scripts/test.sh');
  pool = createPool(url);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('truncate encounters, prescriptions, audit_log, api_keys restart identity');
  await pool.query('insert into api_keys (key_hash, name, provider_id) values ($1, $2, $3)', [
    sha256Hex(API_KEY),
    'integration',
    'prov-int',
  ]);
});

async function withApp<T>(deps: AppDeps, fn: (app: FastifyInstance) => Promise<T>): Promise<T> {
  const app = buildApp({ deps });
  try {
    return await fn(app);
  } finally {
    await app.close();
  }
}

describe('end-to-end against real Postgres', () => {
  it('create -> get -> filtered list -> audit trail', async () => {
    await withApp(realDeps(), async (app) => {
      const created = await app.inject({
        method: 'POST',
        url: '/encounters',
        headers: AUTH_HEADER,
        payload: VALID_BODY,
      });
      expect(created.statusCode).toBe(201);
      const id = created.json().encounterId;

      const fetched = await app.inject({
        method: 'GET',
        url: `/encounters/${id}`,
        headers: AUTH_HEADER,
      });
      expect(fetched.statusCode).toBe(200);
      expect(fetched.json().clinicalData).toEqual(VALID_BODY.clinicalData);

      const filtered = await app.inject({
        method: 'GET',
        url: '/encounters?patientId=P-int-1&from=2026-07-01T00:00:00Z',
        headers: AUTH_HEADER,
      });
      expect(filtered.json().items).toHaveLength(1);

      const misses = await app.inject({
        method: 'GET',
        url: '/encounters?patientId=P-other',
        headers: AUTH_HEADER,
      });
      expect(misses.json().items).toHaveLength(0);

      const audit = await app.inject({
        method: 'GET',
        url: '/audit/encounters',
        headers: AUTH_HEADER,
      });
      expect(audit.statusCode).toBe(200);
      // newest first: list happens after read after create
      expect(audit.json().items.map((r: { action: string }) => r.action)).toEqual([
        'encounter.list',
        'encounter.list',
        'encounter.read',
        'encounter.create',
      ]);
      expect(audit.json().items.every((r: { actor: string }) => r.actor === 'prov-int')).toBe(true);
    });
  });

  it('CRITICAL: an encounter cannot exist without its audit record (tx rollback)', async () => {
    const failingAudit: AuditRepository = {
      ...makeAuditRepository(pool),
      insert: async () => {
        throw new Error('audit store unavailable');
      },
    };

    await withApp(realDeps({ auditRepository: failingAudit }), async (app) => {
      const res = await app.inject({
        method: 'POST',
        url: '/encounters',
        headers: AUTH_HEADER,
        payload: VALID_BODY,
      });

      // the caller gets a generic 500...
      expect(res.statusCode).toBe(500);
      expect(res.json().error.code).toBe('internal_error');
    });

    // ...and the encounter write was rolled back with the failed audit write
    const encounters = await pool.query('select count(*)::int as n from encounters');
    expect(encounters.rows[0].n).toBe(0);
    const audits = await pool.query('select count(*)::int as n from audit_log');
    expect(audits.rows[0].n).toBe(0);
  });

  it('prescription lifecycle + encounter medication-list filter on real SQL', async () => {
    await withApp(realDeps(), async (app) => {
      const rx = await app.inject({
        method: 'POST',
        url: '/prescriptions',
        headers: AUTH_HEADER,
        payload: {
          patientId: 'P-int-1',
          providerId: 'prov-int',
          medicationCode: '104894',
          medicationDisplay: 'Sertraline 50 MG Oral Tablet',
          authoredOn: '2026-07-19T09:00:00Z',
        },
      });
      expect(rx.statusCode).toBe(201);
      const rxId = rx.json().prescriptionId;

      const enc = await app.inject({
        method: 'POST',
        url: '/encounters',
        headers: AUTH_HEADER,
        payload: {
          ...VALID_BODY,
          encounterType: 'medication_review',
          prescriptionIds: [rxId],
        },
      });
      expect(enc.statusCode).toBe(201);

      // any-match against text[] with GIN index — real SQL semantics
      const hit = await app.inject({
        method: 'GET',
        url: `/encounters?prescriptionId=${rxId}`,
        headers: AUTH_HEADER,
      });
      expect(hit.json().items).toHaveLength(1);
      expect(hit.json().items[0].encounterType).toBe('medication_review');

      const patched = await app.inject({
        method: 'PATCH',
        url: `/prescriptions/${rxId}`,
        headers: AUTH_HEADER,
        payload: { status: 'completed' },
      });
      expect(patched.json().status).toBe('completed');

      const del = await app.inject({
        method: 'DELETE',
        url: `/prescriptions/${rxId}`,
        headers: AUTH_HEADER,
      });
      expect(del.statusCode).toBe(204);
    });

    // delete audited with patient linkage even though the row is gone
    const { rows } = await pool.query(
      "select patient_id from audit_log where action = 'prescription.delete'",
    );
    expect(rows).toEqual([{ patient_id: 'P-int-1' }]);
  });

  it('audit trail date-range filtering works on real timestamps', async () => {
    await withApp(realDeps(), async (app) => {
      await app.inject({ method: 'POST', url: '/encounters', headers: AUTH_HEADER, payload: VALID_BODY });

      const past = await app.inject({
        method: 'GET',
        url: '/audit/encounters?to=2000-01-01T00:00:00Z',
        headers: AUTH_HEADER,
      });
      expect(past.json().items).toHaveLength(0);

      const now = await app.inject({
        method: 'GET',
        url: '/audit/encounters?from=2000-01-01T00:00:00Z',
        headers: AUTH_HEADER,
      });
      expect(now.json().items.length).toBeGreaterThan(0);
    });
  });
});
