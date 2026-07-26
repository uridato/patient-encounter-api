/**
 * Tiny helpers for composing filtered queries with positional bind
 * parameters. Extracted once two repositories needed the same pattern
 * (rule of three, applied a little early because the shape was identical).
 * Deliberately NOT a query builder: callers still write SQL.
 */

export interface ParamSink {
  /** Registers a value and returns its placeholder ($1, $2, ...). */
  bind(value: unknown): string;
  /** Values in placeholder order — pass as the query's parameter array. */
  readonly values: unknown[];
}

export function makeParams(): ParamSink {
  const values: unknown[] = [];
  return {
    values,
    bind(value) {
      values.push(value);
      return `$${values.length}`;
    },
  };
}

/**
 * ANDs the given conditions into a WHERE clause; falsy entries (filters the
 * caller skipped) are dropped. Returns '' when nothing applies.
 */
export function composeWhere(
  conditions: Array<string | false | null | undefined | ''>,
): string {
  const active = conditions.filter((c): c is string => Boolean(c));
  return active.length > 0 ? `where ${active.join(' and ')}` : '';
}
