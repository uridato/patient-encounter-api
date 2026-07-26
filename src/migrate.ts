import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { loadDotEnv } from './lib/env.js';

loadDotEnv();

/**
 * Minimal forward-only migration runner: applies migrations/*.sql in
 * filename order, records each in schema_migrations, one transaction per
 * file. An advisory lock guards against two runners racing.
 *
 * Run from the repo root (npm run migrate) — the migrations dir is resolved
 * relative to the working directory.
 */
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');
const ADVISORY_LOCK_KEY = 727_001; // arbitrary app-unique constant

async function migrate(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
    await client.query(
      `create table if not exists schema_migrations (
         name       text primary key,
         applied_at timestamptz not null default now()
       )`,
    );

    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
    const { rows } = await client.query<{ name: string }>('select name from schema_migrations');
    const applied = new Set(rows.map((r) => r.name));

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`applying ${file}`);
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback');
        throw new Error(`migration ${file} failed`, { cause: err });
      }
      count += 1;
    }
    console.log(count === 0 ? 'migrations: nothing to apply' : `migrations: applied ${count}`);
  } finally {
    await client.end();
  }
}

try {
  await migrate();
} catch (err) {
  console.error('migration run failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
