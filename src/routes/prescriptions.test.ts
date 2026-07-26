import { Writable } from 'node:stream';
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
  medicationCode: '104894',
  medicationDisplay: 'Sertraline 50 MG Oral Tablet',
  dosageText: '1 tablet daily with food',
  refillsAllowed: 3,
  authoredOn: '2026-07-20T10:00:00Z',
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

describe('prescriptions CRUD', () => {
  it('creates with defaults, reads back, audits both', async () => {
    const auditRepository = makeInMemoryAuditRepository();
    const app = buildApp({ deps: makeTestDeps({ auditRepository }) });

    const created = await app.inject({
      method: 'POST',
      url: '/prescriptions',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    expect(created.statusCode).toBe(201);
    const rx = created.json();
    expect(rx.status).toBe('active'); // schema default
    expect(rx.metadata.createdBy).toBe(TEST_ACTOR.providerId);

    const fetched = await app.inject({
      method: 'GET',
      url: `/prescriptions/${rx.prescriptionId}`,
      headers: AUTH_HEADER,
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().medicationCode).toBe('104894');
    await app.close();

    expect(auditRepository.entries.map((e) => e.action)).toEqual([
      'prescription.create',
      'prescription.read',
    ]);
    expect(auditRepository.entries.every((e) => e.patientId === 'P123')).toBe(true);
  });

  it('updates partially, rejects empty patches, audits the update', async () => {
    const auditRepository = makeInMemoryAuditRepository();
    const app = buildApp({ deps: makeTestDeps({ auditRepository }) });

    const created = await app.inject({
      method: 'POST',
      url: '/prescriptions',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    const id = created.json().prescriptionId;

    const updated = await app.inject({
      method: 'PATCH',
      url: `/prescriptions/${id}`,
      headers: AUTH_HEADER,
      payload: { status: 'on-hold' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().status).toBe('on-hold');
    expect(updated.json().dosageText).toBe(VALID_BODY.dosageText); // untouched

    const empty = await app.inject({
      method: 'PATCH',
      url: `/prescriptions/${id}`,
      headers: AUTH_HEADER,
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
    await app.close();

    expect(auditRepository.entries.map((e) => e.action)).toContain('prescription.update');
  });

  it('deletes, audits the deleted patient linkage, then 404s', async () => {
    const auditRepository = makeInMemoryAuditRepository();
    const app = buildApp({ deps: makeTestDeps({ auditRepository }) });

    const created = await app.inject({
      method: 'POST',
      url: '/prescriptions',
      headers: AUTH_HEADER,
      payload: VALID_BODY,
    });
    const id = created.json().prescriptionId;

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/prescriptions/${id}`,
      headers: AUTH_HEADER,
    });
    expect(deleted.statusCode).toBe(204);

    const gone = await app.inject({
      method: 'GET',
      url: `/prescriptions/${id}`,
      headers: AUTH_HEADER,
    });
    expect(gone.statusCode).toBe(404);
    await app.close();

    const del = auditRepository.entries.find((e) => e.action === 'prescription.delete');
    expect(del?.patientId).toBe('P123'); // trail keeps linkage after the row is gone
  });

  it('filters the list by status and patient', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    await app.inject({ method: 'POST', url: '/prescriptions', headers: AUTH_HEADER, payload: VALID_BODY });
    await app.inject({
      method: 'POST',
      url: '/prescriptions',
      headers: AUTH_HEADER,
      payload: { ...VALID_BODY, patientId: 'P456', status: 'completed' },
    });

    const byStatus = await app.inject({
      method: 'GET',
      url: '/prescriptions?status=completed',
      headers: AUTH_HEADER,
    });
    expect(byStatus.json().items).toHaveLength(1);
    expect(byStatus.json().items[0].patientId).toBe('P456');

    const byPatient = await app.inject({
      method: 'GET',
      url: '/prescriptions?patientId=P123',
      headers: AUTH_HEADER,
    });
    expect(byPatient.json().items).toHaveLength(1);
    await app.close();
  });

  it('requires auth and validates input without echoing values', async () => {
    const { stream, output } = captureStream();
    const app = buildApp({ deps: makeTestDeps(), logStream: stream });

    const noAuth = await app.inject({ method: 'POST', url: '/prescriptions', payload: VALID_BODY });
    expect(noAuth.statusCode).toBe(401);

    const bad = await app.inject({
      method: 'POST',
      url: '/prescriptions',
      headers: AUTH_HEADER,
      payload: { ...VALID_BODY, status: 'refilled', medicationCode: '' },
    });
    expect(bad.statusCode).toBe(400);
    const paths = bad.json().error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['status', 'medicationCode']));

    await app.inject({ method: 'POST', url: '/prescriptions', headers: AUTH_HEADER, payload: VALID_BODY });
    await app.close();

    // red/amber prescription fields never reach logs
    expect(output()).not.toContain('P123');
    expect(output()).not.toContain('Sertraline');
    expect(output()).not.toContain('tablet daily');
  });
});
