import { describe, expect, it } from 'vitest';
import { scrubText } from './scrub.js';

describe('scrubText', () => {
  it('scrubs identifier-shaped content out of free text', () => {
    const input =
      'row for P123 (also P-98765) failed: dob 1984-03-12, ' +
      'contact jane.doe@example.com or 555-867-5309, ssn 123-45-6789, ' +
      'encounter at 2026-07-20T14:30:00Z';

    const out = scrubText(input);

    expect(out).not.toMatch(/P123|P-98765|1984|example\.com|867-5309|123-45-6789|2026-07/);
    expect(out).toContain('[PATIENT-ID]');
    expect(out).toContain('[DATE]');
    expect(out).toContain('[EMAIL]');
    expect(out).toContain('[PHONE]');
    expect(out).toContain('[SSN]');
  });

  it('leaves ordinary error prose intact', () => {
    const input = 'connection refused to db:5432 after 3 retries (code ECONNREFUSED)';
    expect(scrubText(input)).toBe(input);
  });

  it('does not mangle uuids or long numeric ids', () => {
    const input = 'encounter 54edc957-a2d8-47d6-8fcd-86c4461593af seq 1785086711220';
    expect(scrubText(input)).toBe(input);
  });
});
