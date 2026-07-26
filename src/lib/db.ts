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

/** Minimal query surface satisfied by both a Pool and a PoolClient. */
export interface Queryable {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<pg.QueryResult<R>>;
}

/**
 * Runs fn inside a transaction. Repository methods accept an optional
 * Queryable so a service can group writes (e.g. encounter + its audit
 * record) atomically.
 */
export type RunInTransaction = <T>(fn: (q: Queryable) => Promise<T>) => Promise<T>;

export function makeRunInTransaction(pool: pg.Pool): RunInTransaction {
  return async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  };
}
