import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { makeTestDeps, TEST_ACTOR, TEST_API_KEY } from '../testing/test-deps.js';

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

describe('api-key auth', () => {
  it('rejects requests without a key', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({ method: 'GET', url: '/whoami' });
    await app.close();

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('unauthorized');
  });

  it('rejects malformed authorization headers', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({
      method: 'GET',
      url: '/whoami',
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
    });
    await app.close();

    expect(res.statusCode).toBe(401);
  });

  it('rejects unknown keys with the same 401 as missing keys', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({
      method: 'GET',
      url: '/whoami',
      headers: { authorization: 'Bearer pek_not_a_real_key' },
    });
    await app.close();

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('unauthorized');
  });

  it('attaches the actor for a valid key and never logs the key', async () => {
    const { stream, output } = captureStream();
    const app = buildApp({ deps: makeTestDeps(), logStream: stream });
    const res = await app.inject({
      method: 'GET',
      url: '/whoami',
      headers: { authorization: `Bearer ${TEST_API_KEY}` },
    });
    await app.close();

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ actor: TEST_ACTOR });
    expect(output()).not.toContain(TEST_API_KEY);
  });

  it('keeps /health public', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({ method: 'GET', url: '/health' });
    await app.close();

    expect(res.statusCode).toBe(200);
  });
});
