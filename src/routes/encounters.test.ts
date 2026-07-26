import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import {
  makeInMemoryEncounterRepository,
  makeTestDeps,
  TEST_ACTOR,
  TEST_API_KEY,
} from '../testing/test-deps.js';

const AUTH_HEADER = { authorization: `Bearer ${TEST_API_KEY}` };

const VALID_BODY = {
  patientId: 'P123',
  providerId: 'prov-9',
  encounterDate: '2026-07-20T14:30:00Z',
  encounterType: 'initial_assessment',
  clinicalData: { notes: 'patient reports improved sleep', phq9Score: 8 },
};

function captureStream(): { stream: Writable; output: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(String(chunk));
      cb();
    },
  });
  return { stream, output: () => chunks.join('') };
}

describe('POST /encounters', () => {
  it('creates an encounter, persists it, stamps created_by from the actor', async () => {
    const encounterRepository = makeInMemoryEncounterRepository();
    const app = buildApp({ deps: makeTestDeps({ encounterRepository }) });

    const res = await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    await app.close();

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.encounterId).toBeTruthy();
    expect(body.patientId).toBe('P123');
    expect(body.encounterType).toBe('initial_assessment');
    expect(body.clinicalData).toEqual(VALID_BODY.clinicalData);
    expect(body.metadata.createdBy).toBe(TEST_ACTOR.providerId);

    // persisted, not just echoed
    const stored = encounterRepository.store.get(body.encounterId);
    expect(stored?.patientId).toBe('P123');
  });

  it('rejects invalid bodies with per-field details', async () => {
    const app = buildApp({ deps: makeTestDeps() });

    const res = await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: {
        providerId: 'prov-9',
        encounterDate: 'yesterday afternoon',
        encounterType: 'chat',
      },
    });
    await app.close();

    expect(res.statusCode).toBe(400);
    const paths = res.json().error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['patientId', 'encounterDate', 'encounterType']));
  });

  it('requires authentication', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({ method: 'POST', url: '/encounters', payload: VALID_BODY });
    await app.close();

    expect(res.statusCode).toBe(401);
  });

  it('gets an encounter by id and 404s unknown ids with a safe message', async () => {
    const encounterRepository = makeInMemoryEncounterRepository();
    const app = buildApp({ deps: makeTestDeps({ encounterRepository }) });

    const created = await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    const id = created.json().encounterId;

    const found = await app.inject({ method: 'GET', url: `/encounters/${id}`, headers: AUTH_HEADER });
    expect(found.statusCode).toBe(200);
    expect(found.json().encounterId).toBe(id);

    const missing = await app.inject({
      method: 'GET',
      url: '/encounters/00000000-0000-4000-8000-000000000000',
      headers: AUTH_HEADER,
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.message).toBe('The requested encounter was not found');

    const badId = await app.inject({
      method: 'GET',
      url: '/encounters/not-a-uuid',
      headers: AUTH_HEADER,
    });
    expect(badId.statusCode).toBe(400);
    await app.close();
  });

  it('filters the list by patient, provider and date range', async () => {
    const encounterRepository = makeInMemoryEncounterRepository();
    const app = buildApp({ deps: makeTestDeps({ encounterRepository }) });

    const seed = [
      { ...VALID_BODY, patientId: 'P1', providerId: 'prA', encounterDate: '2026-07-01T10:00:00Z' },
      { ...VALID_BODY, patientId: 'P1', providerId: 'prB', encounterDate: '2026-07-10T10:00:00Z' },
      { ...VALID_BODY, patientId: 'P2', providerId: 'prA', encounterDate: '2026-07-20T10:00:00Z' },
    ];
    for (const payload of seed) {
      await app.inject({ method: 'POST', url: '/encounters', headers: AUTH_HEADER, payload });
    }

    const byPatient = await app.inject({
      method: 'GET',
      url: '/encounters?patientId=P1',
      headers: AUTH_HEADER,
    });
    expect(byPatient.json().items).toHaveLength(2);

    const byProvider = await app.inject({
      method: 'GET',
      url: '/encounters?providerId=prA',
      headers: AUTH_HEADER,
    });
    expect(byProvider.json().items).toHaveLength(2);

    const byRange = await app.inject({
      method: 'GET',
      url: '/encounters?from=2026-07-05T00:00:00Z&to=2026-07-15T00:00:00Z',
      headers: AUTH_HEADER,
    });
    expect(byRange.json().items).toHaveLength(1);
    expect(byRange.json().items[0].providerId).toBe('prB');

    // newest first
    const all = await app.inject({ method: 'GET', url: '/encounters', headers: AUTH_HEADER });
    expect(all.json().items.map((e: { patientId: string }) => e.patientId)).toEqual(['P2', 'P1', 'P1']);

    const capped = await app.inject({
      method: 'GET',
      url: '/encounters?limit=1000',
      headers: AUTH_HEADER,
    });
    expect(capped.statusCode).toBe(400); // above the cap is rejected, not silently clamped
    await app.close();
  });

  it('carries a medication list and filters encounters by prescription', async () => {
    const encounterRepository = makeInMemoryEncounterRepository();
    const app = buildApp({ deps: makeTestDeps({ encounterRepository }) });
    const rxA = '11111111-1111-4111-8111-111111111111';
    const rxB = '22222222-2222-4222-8222-222222222222';

    const created = await app.inject({
      method: 'POST',
      url: '/encounters',
      headers: AUTH_HEADER,
      payload: { ...VALID_BODY, encounterType: 'medication_review', prescriptionIds: [rxA, rxB] },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().encounterType).toBe('medication_review');
    expect(created.json().prescriptionIds).toEqual([rxA, rxB]);

    await app.inject({ method: 'POST', url: '/encounters', headers: AUTH_HEADER, payload: VALID_BODY });

    const byRx = await app.inject({
      method: 'GET',
      url: `/encounters?prescriptionId=${rxA}`,
      headers: AUTH_HEADER,
    });
    expect(byRx.json().items).toHaveLength(1);
    expect(byRx.json().items[0].prescriptionIds).toContain(rxA);

    const byOther = await app.inject({
      method: 'GET',
      url: '/encounters?prescriptionId=33333333-3333-4333-8333-333333333333',
      headers: AUTH_HEADER,
    });
    expect(byOther.json().items).toHaveLength(0);

    const badRx = await app.inject({
      method: 'GET',
      url: '/encounters?prescriptionId=not-a-uuid',
      headers: AUTH_HEADER,
    });
    expect(badRx.statusCode).toBe(400);
    await app.close();
  });

  it('logs the creation without any PHI', async () => {
    const { stream, output } = captureStream();
    const app = buildApp({ deps: makeTestDeps(), logStream: stream });

    await app.inject({ method: 'POST', url: '/encounters', headers: AUTH_HEADER, payload: VALID_BODY });
    await app.close();

    expect(output()).toContain('encounter created');
    expect(output()).not.toContain('P123');
    expect(output()).not.toContain('sleep'); // clinicalData content
  });
});
