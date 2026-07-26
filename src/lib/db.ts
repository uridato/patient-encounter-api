import pg from 'pg';

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({
    connectionString,
    max: 10,
    // Fail fast instead of queueing forever when the DB is unreachable.
    connectionTimeoutMillis: 5_000,
  });
}

export type DbPool = pg.Pool;
