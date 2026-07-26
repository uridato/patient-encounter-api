import { describe, expect, it } from 'vitest';
import { composeWhere, makeParams } from './sql.js';

describe('sql helpers', () => {
  it('numbers placeholders in bind order and collects values', () => {
    const p = makeParams();
    expect(p.bind('a')).toBe('$1');
    expect(p.bind(2)).toBe('$2');
    expect(p.values).toEqual(['a', 2]);
  });

  it('composes only the active conditions', () => {
    const p = makeParams();
    const skippedFilter: string | undefined = undefined;
    const where = composeWhere([
      skippedFilter && `provider_id = ${p.bind(skippedFilter)}`,
      `patient_id = ${p.bind('P1')}`,
      `occurred_at >= ${p.bind('2026-01-01')}`,
    ]);
    expect(where).toBe('where patient_id = $1 and occurred_at >= $2');
    expect(p.values).toEqual(['P1', '2026-01-01']);
  });

  it('returns empty string when no filters apply', () => {
    expect(composeWhere([undefined, false, ''])).toBe('');
  });
});
