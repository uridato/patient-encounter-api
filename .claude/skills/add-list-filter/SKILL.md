---
name: add-list-filter
description: Add a query filter to a list endpoint (encounters, audit trail, or a future one).
---

# Add a filter to a list endpoint

## Steps

1. **Domain** — add the optional field to the list-query Zod schema
   (`ListEncountersQuerySchema` / `ListAuditQuerySchema` in `src/domain/`).
   Bound it (max length, enum, ISO date) — query params are attacker input.
2. **Repository** — one line in the `composeWhere([...])` array
   (`src/repositories/*.ts`), binding the value via `p.bind(...)`. Never
   interpolate the value into the SQL string.
3. **Index** — check whether the new predicate needs an index
   (`migrations/`, additive). Rule of thumb: filters used by real callers
   on large tables do; rarely-used ones can wait.
4. **Fakes** — mirror the filter in the in-memory repository
   (`src/testing/test-deps.ts`) with identical semantics.
5. **Tests** — extend the filter-matrix test: rows that match, rows that
   don't, combination with an existing filter.
6. **Logging** — if the filter value could identify a patient, do NOT add
   it to route logs (log counts/shape only — see the list route comments).

## Checklist

- [ ] Value always bound, never string-interpolated
- [ ] Fake and SQL agree (unit + integration both green)
- [ ] Filter value absent from logs if it's red/amber-classified

## Prove

```bash
./scripts/test.sh
# live: list with the new filter -> expected subset; check log line has counts only
```
