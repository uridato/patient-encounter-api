/**
 * Best-effort content scrubbing for free text that can reach logs — above
 * all error messages, which love to quote input ("invalid input syntax
 * for type uuid: \"P123\""). Defence-in-depth BEHIND the structured
 * whitelist: patterns catch known identifier SHAPES; they cannot catch
 * names or arbitrary prose. The production answer is dedicated PHI
 * detection (MS Presidio, AWS Comprehend Medical) at the log-shipping
 * boundary — documented in the README.
 */
const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  // order matters: most specific shapes first
  [/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]'],
  [/\b(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/g, '[PHONE]'],
  // ISO-ish dates/timestamps: in error text these are data values (DOB,
  // encounter dates), not log timestamps (those are structured fields)
  [/\b\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?\b/g, '[DATE]'],
  // this system's patient-id shape (P123 / P-1001)
  [/\bP-?\d{2,}\b/g, '[PATIENT-ID]'],
];

export function scrubText(text: string): string {
  let out = text;
  for (const [pattern, token] of RULES) {
    out = out.replace(pattern, token);
  }
  return out;
}
