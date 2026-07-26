---
name: add-value-set-value
description: Add a new allowed value to any domain value-set (e.g. a new encounter type). Code-only change by design — no migration.
---

# Add a value to a domain value-set

Value-sets are enforced by Zod at the API boundary; the DB stores TEXT on
purpose (schema-wide policy — see README "Design decisions"). Adding a
value is therefore a code-only change.

## Steps

1. **Domain** — add the value to the const array in `src/domain/*.ts`
   (e.g. `ENCOUNTER_TYPES` in `src/domain/encounter.ts`). One line.
2. **Shape validation (optional)** — if the new value implies a specific
   `clinicalData` shape, add a Zod refinement where the schema is defined.
3. **Test** — extend an existing route test with the new value on the happy
   path; keep the invalid-value test asserting the 400 lists the field.

## Checklist

- [ ] No migration was needed (if you wrote one, you're changing a column,
      not a value-set — use `add-entity-field`)
- [ ] `npm test` green
- [ ] Old stored rows with prior values still read back fine (values are
      never rewritten)

## Prove

```bash
npm test
# and live: POST with the new value -> 201; POST with a bogus value -> 400
```
