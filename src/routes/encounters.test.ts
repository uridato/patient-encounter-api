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
