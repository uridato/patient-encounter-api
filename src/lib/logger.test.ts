import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { makeTestDeps } from '../testing/test-deps.js';
import { REDACTED, safeLogPayload, UNCLASSIFIED } from './logger.js';

function captureStream(): { stream: Writable; lines: () => string[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(String(chunk));
      cb();
    },
  });
  return { stream, lines: () => chunks.join('').split('\n').filter(Boolean) };
}

describe('safeLogPayload', () => {
  it('passes green fields, masks red/amber, flags unclassified', () => {
    const result = safeLogPayload({
      encounterId: 'e-1',
      encounterType: 'follow_up',
      patientId: 'P123',
      clinicalData: { notes: 'saw patient John Doe' },
      notes: 'free text',
      someNewField: 'whatever',
    });

    expect(result).toEqual({
      encounterId: 'e-1',
      encounterType: 'follow_up',
      patientId: REDACTED,
      clinicalData: REDACTED,
      notes: REDACTED,
      someNewField: UNCLASSIFIED,
    });
  });

  it('accepts snake_case field names', () => {
    expect(safeLogPayload({ patient_id: 'P123' })).toEqual({ patient_id: REDACTED });
  });
});

describe('request logging', () => {
  it('never logs PHI passed via query string', async () => {
    const { stream, lines } = captureStream();
    const app = buildApp({ deps: makeTestDeps(), logStream: stream });

    await app.inject({
      method: 'GET',
      url: '/health?patientId=P123&name=John%20Doe',
    });
    await app.close();

    const output = lines().join('\n');
    expect(output).not.toContain('P123');
    expect(output).not.toContain('John');
    expect(output).not.toContain('patientId=');

    const withReq = lines()
      .map((l) => JSON.parse(l) as { req?: { path?: string; requestId?: string } })
      .filter((l) => l.req);
    expect(withReq.length).toBeGreaterThan(0);
    expect(withReq[0]?.req?.path).toBe('/health');
    expect(withReq[0]?.req?.requestId).toBeTruthy();
  });
});
