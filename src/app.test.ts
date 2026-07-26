import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { makeTestDeps } from './testing/test-deps.js';

describe('app', () => {
  it('responds ok on /health', async () => {
    const app = buildApp({ deps: makeTestDeps() });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });
});
