# Testing Strategy

## How to run

```bash
npm test                # unit layer: fast, no infrastructure
./scripts/test.sh       # everything: unit + integration against a throwaway
                        # Postgres container (never touches the dev database)
```

## Test architecture

Two layers, split by what they need to run:

| Layer | Where | Storage | Runs in |
|-------|-------|---------|---------|
| Unit / route | `src/**/*.test.ts` | in-memory fakes (`src/testing/`) | ~200ms |
| Integration | `tests/integration/` | real Postgres (throwaway container) | a few seconds |

Both layers drive the **real app** via `app.inject()` — routes, auth hook,
validation, error mapping, services are always the production code path. The
unit layer swaps only the storage (via the `AppDeps` seam); the integration
layer swaps nothing.

## What I Tested — the 3 critical tests

1. **PHI never reaches logs** (`src/lib/logger.test.ts`,
   `src/routes/encounters.test.ts`): requests carrying patient identifiers in
   query strings and bodies produce log output containing none of them —
   asserted against the actual emitted log bytes, not the logger's input.
   *Why critical:* it is the assignment's #1 security requirement, and the
   failure mode (PHI in shipped logs) is silent, unbounded, and irreversible.

2. **Errors are actionable but leak-free** (`src/plugins/error-handling.test.ts`):
   invalid input → 400 naming the failing *fields* while echoing no submitted
   *values*; unexpected errors (thrown message contains PHI) → generic 500
   whose body leaks nothing, while the full error is logged for operators;
   malformed JSON is never echoed back.
   *Why critical:* error paths are where frameworks leak by default — parser
   errors quote the body, stack traces quote values.

3. **An encounter cannot exist without its audit record**
   (`tests/integration/api.integration.test.ts`): with the audit store forced
   to fail, POST /encounters returns 500 **and the encounter row does not
   exist** — the write rolled back with its trail entry. Provable only
   against a real database, which is why the integration layer exists.
   *Why critical:* untracked PHI writes/disclosures are the compliance
   failure mode this system exists to prevent.

Supporting (non-critical) coverage: auth semantics (uniform 401s, key never
logged), filter/pagination correctness (fakes + real SQL), audit trail
completeness and its self-auditing (`audit.read`), safe 404s.

## What I'd Test With More Time (prioritized)

1. **Scrub-pattern breadth** — thrown-error text now passes through the
   pattern scrubber (the 500-path test asserts logs contain `[PATIENT-ID]`
   /`[EMAIL]` tokens, not values), but regexes can't catch names or free
   prose. Property-based tests over generated PHI-shaped strings, then
   Presidio-class detection at log shipping.
2. **Authorization scopes** — once keys carry scopes (compliance-only audit
   endpoint), test the 403 matrix.
3. **Concurrency** — parallel creates with the same idempotency semantics,
   advisory-lock behavior of the migration runner under two racers.
4. **Migration lifecycle** — apply-from-zero equals apply-incrementally;
   failure mid-file leaves schema_migrations consistent.
5. **Property-based fuzzing** of the validation boundary (fast-check) —
   random malformed payloads never crash, never 500, never echo input.

## How I Made This Testable

- **`buildApp()` returns an unbound app** — tests use `app.inject()`; no
  ports, no HTTP client, no flake.
- **`AppDeps` seam** — repositories and the transaction runner are injected;
  fakes live in `src/testing/` and mirror SQL semantics (same filters, same
  ordering) so unit tests stay honest.
- **Injectable log stream** — the PHI tests assert on real emitted bytes.
- **Real services over fakes** — business logic (audit rules, 404 semantics)
  is always the production code; only storage is swapped.
- **Throwaway DB per test run** — `scripts/test.sh` provisions an isolated
  compose project on port 5433, migrates, runs, destroys; `beforeEach`
  truncates. The dev database is never touched.

## What I deliberately did NOT test

- HTTP-over-a-real-port e2e — `inject()` exercises the same routing/parsing;
  a live port adds flake without signal at this scale.
- Framework/library internals (Fastify routing, Zod parsing, pg pooling).
- Coverage percentage as a goal — the suite is organized around failure
  modes that matter, not line counts.
