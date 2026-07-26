---
name: add-entity-field
description: Add a new field/column to an entity (e.g. a field on encounters), including the mandatory data-classification step.
---

# Add a field to an entity

Touches every layer, top to bottom. The one step people forget is the one
that matters most here: **classify the field** — unclassified fields show
up in logs as `[UNCLASSIFIED]` instead of leaking, and that marker means
this step was skipped.

## Steps

1. **Migration** — new `migrations/NNN_*.sql` (next number), additive only
   (`alter table ... add column`, nullable or defaulted so old rows stay
   valid). Never edit an applied migration file.
2. **Classification** — add the field to
   `src/lib/data-classification.ts`: `red` (identifies a patient),
   `amber` (free text that may contain PHI), or `green` (operational).
   When unsure, pick red and discuss.
3. **Domain** — extend the entity interface + the create/update Zod schema
   in `src/domain/`.
4. **Repository** — add the column to the INSERT and to the row-mapping
   function in `src/repositories/`.
5. **Fakes** — mirror the field in `src/testing/test-deps.ts` so unit
   tests stay honest.
6. **Tests** — happy path carries the field through create→get; if red or
   amber, extend the PHI-log test to assert the new field's value never
   appears in log output.

## Checklist

- [ ] `npm run migrate` applies cleanly AND a second run is a no-op
- [ ] Field classified (grep it in `data-classification.ts`)
- [ ] `./scripts/test.sh` fully green (integration hits the real column)
- [ ] If red/amber: log test asserts the value is absent from logs

## Prove

```bash
./scripts/test.sh
# live: create with the new field, read it back, check server log is clean
```
