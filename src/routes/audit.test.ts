import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import {
  makeInMemoryAuditRepository,
  makeTestDeps,
  TEST_ACTOR,
  TEST_API_KEY,
} from '../testing/test-deps.js';

const AUTH_HEADER = { authorization: `Bearer ${TEST_API_KEY}` };

const VALID_BODY = {
  patientId: 'P123',
  providerId: 'prov-9',
  encounterDate: '2026-07-20T14:30:00Z',
  encounterType: 'follow_up',
  clinicalData: {},
};

function setup() {
  const auditRepository = makeInMemoryAuditRepository();
  const app = buildApp({ deps: makeTestDeps({ auditRepository }) });
  return { app, audit: auditRepository };
}

describe('audit trail', () => {
  it('records create, read and list accesses with actor and patient linkage', async () => {
    const { app, audit } = setup();

    const created = await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    const id = created.json().encounterId;
    await app.inject({ method: 'GET', url: `/encounters/${id}`, headers: AUTH_HEADER });
    await app.inject({ method: 'GET', url: '/encounters?patientId=P123', headers: AUTH_HEADER });
    await app.close();

    expect(audit.entries.map((e) => e.action)).toEqual([
      'encounter.create',
      'encounter.read',
      'encounter.list',
    ]);
    for (const entry of audit.entries) {
      expect(entry.actor).toBe(TEST_ACTOR.providerId);
      expect(entry.requestId).toBeTruthy();
      expect(entry.patientId).toBe('P123');
    }
    expect(audit.entries[0]?.resourceId).toBe(id);
    // three separate requests -> three distinct correlation ids
    expect(new Set(audit.entries.map((e) => e.requestId)).size).toBe(3);
  });

  it('does not record an audit entry when nothing was disclosed', async () => {
    const { app, audit } = setup();

    await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: { ...VALID_BODY, encounterType: 'bogus' },
    });
    await app.inject({
      method: 'GET',
      url: '/encounters/00000000-0000-4000-8000-000000000000',
      headers: AUTH_HEADER,
    });
    await app.close();

    expect(audit.entries).toEqual([]);
  });

  it('serves the trail via GET /audit/encounters and audits that read too', async () => {
    const { app, audit } = setup();

    await app.inject({ method: 'POST', url: '/encounters', headers: AUTH_HEADER, payload: VALID_BODY });
    const res = await app.inject({ method: 'GET', url: '/audit/encounters', headers: AUTH_HEADER });
    await app.close();

    expect(res.statusCode).toBe(200);
    const items = res.json().items;
    expect(items).toHaveLength(1);
    expect(items[0].action).toBe('encounter.create');
    expect(items[0].actor).toBe(TEST_ACTOR.providerId);

    // reading the audit trail is itself a disclosure
    expect(audit.entries.map((e) => e.action)).toEqual(['encounter.create', 'audit.read']);
  });

  it('requires authentication', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'GET', url: '/audit/encounters' });
    await app.close();
    expect(res.statusCode).toBe(401);
  });
});
