---
name: add-endpoint
description: Add a new HTTP endpoint (or a whole new resource vertical), wired through auth, validation, audit, and error handling.
---

# Add an endpoint

New endpoints inherit auth, the error envelope, and PHI-safe logging for
free — but the **audit policy decision** is yours to make explicitly.

## Steps

1. **Domain** — request/param/query Zod schemas in `src/domain/`; response
   type. New resource? New file mirroring `encounter.ts`.
2. **Repository** — parameterized SQL only; reuse `makeParams`/
   `composeWhere` from `src/lib/sql.ts` for filtered reads. New resource →
   new repository file + in-memory fake in `src/testing/test-deps.ts`.
3. **Service** — business rules live here. Decide and implement the audit
   policy for this operation:
   - discloses PHI on read → `audit.insert(...)` awaited BEFORE returning;
   - writes PHI → repository write + audit entry inside ONE
     `runInTransaction` block;
   - touches no PHI → document why no entry is needed.
   Add the action name to `AUDIT_ACTIONS` in `src/domain/audit.ts`.
4. **Route** — thin: `Schema.parse` → service call with `ctxOf(req)` →
   response. Log only green fields (counts, ids, types — never filter
   values or clinical content).
5. **Wire** — register in `src/app.ts`; extend `AppDeps` if a new
   repository was added (and `server.ts` + test deps accordingly).
6. **Tests** — route happy path + validation 400 + 401 without key +
   audit entry assertions; integration coverage if it has interesting SQL
   or transactional behavior.

## Checklist

- [ ] Route registered WITHOUT `config.public` (auth applies) — `public`
      is for health checks only
- [ ] Audit decision made and implemented (or explicitly documented away)
- [ ] Error paths return the standard envelope (comes free unless you
      catch errors yourself — prefer not to)
- [ ] Response contains only fields the caller is entitled to
- [ ] `./scripts/test.sh` fully green

## Prove

```bash
./scripts/test.sh
# live: exercise the endpoint with/without a key; check the audit trail
# recorded what you decided it should; check logs stay PHI-free
```
