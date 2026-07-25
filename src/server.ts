import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

const app = buildApp();

try {
  await app.listen({ port, host });
  // eslint-disable-next-line no-console -- replaced by structured logger in T4
  console.log(`patient-encounter-api listening on ${host}:${port}`);
} catch (err) {
  console.error('failed to start server', err);
  process.exit(1);
}
