import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../app.js';
import { makeTestDeps, TEST_API_KEY } from '../testing/test-deps.js';

const AUTH_HEADER = { authorization: `Bearer ${TEST_API_KEY}` };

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

const BodySchema = z.object({
  encounterType: z.enum(['initial_assessment', 'follow_up']),
  patientId: z.string().min(1),
});

function buildTestApp() {
  const { stream, output } = captureStream();
  const app = buildApp({ deps: makeTestDeps(), logStream: stream });
  app.post('/validated', async (req) => {
    const body = BodySchema.parse(req.body);
    return { ok: true, encounterType: body.encounterType };
  });
  app.get('/boom', async () => {
    throw new Error('db exploded: patient P123 (jane.doe@example.com) row invalid');
  });
  return { app, output };
}

describe('error handling', () => {
  it('maps Zod errors to 400 with field-level details, without echoing values', async () => {
    const { app } = buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/validated',
      headers: AUTH_HEADER,
      // valid patientId (PHI) alongside an invalid field — the validation
      // details must reference fields by PATH, never quote submitted values
      payload: { encounterType: 'nope', patientId: 'P123' },
    });
    await app.close();

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('validation_failed');
    expect(body.error.requestId).toBeTruthy();
    const paths = body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toContain('encounterType');
    expect(res.body).not.toContain('P123');
    expect(res.body).not.toContain('nope');
  });

  it('returns generic 500 without internal details, logs server-side', async () => {
    const { app, output } = buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/boom', headers: AUTH_HEADER });
    await app.close();

    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.error).toEqual({
      code: 'internal_error',
      message: 'An internal error occurred',
      requestId: expect.any(String),
    });
    // response leaks nothing internal — above all not the PHI embedded in
    // the error message
    expect(res.body).not.toContain('P123');
    expect(res.body).not.toContain('exploded');
    expect(res.body).not.toContain('stack');
    // ...the error IS logged for operators, but with identifier-shaped
    // content scrubbed even from the free-text message (T14 scrubber)
    expect(output()).toContain('db exploded');
    expect(output()).toContain('[PATIENT-ID]');
    expect(output()).toContain('[EMAIL]');
    expect(output()).not.toContain('P123');
    expect(output()).not.toContain('example.com');
  });

  it('handles malformed JSON without echoing the payload', async () => {
    const { app } = buildTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/validated',
      headers: { ...AUTH_HEADER, 'content-type': 'application/json' },
      payload: '{"patientId": "P123", broken',
    });
    await app.close();

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('bad_request');
    expect(res.body).not.toContain('P123');
  });

  it('404s unknown routes with a safe envelope', async () => {
    const { app } = buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/nope', headers: AUTH_HEADER });
    await app.close();

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });
});
