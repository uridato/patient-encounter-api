# Patient Encounter API

HIPAA-conscious REST service for patient encounter records — JiminiHealth
Senior Backend Engineer take-home (Assignment 1).

TypeScript + Fastify + Zod + PostgreSQL. Three endpoints, an append-only
audit trail, and a logging layer that treats PHI as radioactive.

## Setup & Running

Requirements: Node ≥ 20, Docker (with compose).

```bash
./scripts/run.sh        # .env from template -> deps -> postgres (docker)
                        # -> migrations -> build -> serve on :3000
```

Create an API key, then talk to the API:

```bash
npm run seed:dev-key    # prints the key ONCE; only its hash is stored
export KEY=pek_...      # from the output

curl -s localhost:3000/health                     # public
curl -s -H "Authorization: Bearer $KEY" localhost:3000/whoami

curl -s -X POST localhost:3000/encounters \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -d '{
    "patientId": "P-1001",
    "providerId": "prov-77",
    "encounterDate": "2026-07-20T14:30:00Z",
    "encounterType": "initial_assessment",
    "clinicalData": {"notes": "initial intake", "phq9Score": 8}
  }'

curl -s -H "Authorization: Bearer $KEY" localhost:3000/encounters/<encounterId>
curl -s -H "Authorization: Bearer $KEY" 'localhost:3000/encounters?patientId=P-1001&from=2026-07-01T00:00:00Z'
curl -s -H "Authorization: Bearer $KEY" 'localhost:3000/audit/encounters?from=2026-07-01T00:00:00Z'
```

### All commands

| Command | What it does |
|---|---|
| `./scripts/run.sh` | full stack from zero: env → deps → db → migrate → build → serve |
| `./scripts/dev.sh` | same, but `tsx watch` instead of build+serve |
| `./scripts/test.sh` (= `npm run test:all`) | unit + integration tests against a throwaway db |
| `npm test` | unit tests only (no infrastructure needed) |
| `npm run test:integration` | integration tests (expects `TEST_DATABASE_URL`; normally via test.sh) |
| `npm run migrate` | apply pending `migrations/*.sql` |
| `npm run seed:dev-key -- --provider X --name Y` | mint an API key (prints once, stores hash) |
| `npm run build` / `npm run typecheck` | compile to `dist/` / type-check everything incl. tests |

## API

| Method & path | Purpose | Notes |
|---|---|---|
| `GET /health` | liveness | public (no auth) |
| `GET /whoami` | verify a key | returns the actor (provider) behind the key |
| `POST /encounters` | create encounter | 201 + record; validated by Zod |
| `GET /encounters/:encounterId` | fetch one | UUID-validated param; safe 404 |
| `GET /encounters` | filtered list | `patientId`, `providerId`, `from`, `to`, `limit` (≤100), `offset` |
| `GET /audit/encounters` | compliance trail | `from`, `to`, `limit`, `offset`; who accessed whose data, when |

**Auth:** `Authorization: Bearer <key>` on everything but `/health`.
Missing/malformed/unknown keys are one uniform `401` (no key-probing).

**Errors:** one envelope everywhere:
`{"error": {"code", "message", "requestId", "details?"}}`.
Validation failures (400) name the failing *fields*; no submitted *values*
are ever echoed. Unexpected errors return a generic 500 — the `requestId`
correlates with server logs, where the full error lives.

## Architecture

```
src/
  routes/        HTTP: parse (Zod) -> call service -> shape response
  services/      business rules: audit policy, transactions, 404 semantics
  repositories/  SQL only (parameterized), row <-> domain mapping
  domain/        types + Zod schemas (the validation boundary)
  plugins/       auth (bearer -> actor), central error handling
  lib/           db pool + tx, PHI-safe logger, data classification, sql helpers
migrations/      plain SQL, applied in order by src/migrate.ts
```

Dependencies flow downward only. Everything below `routes` is
constructor-injected (`AppDeps`), which is what makes the test strategy
work — see [TESTING.md](TESTING.md).

## Design decisions (and their trade-offs)

**Real PostgreSQL instead of the permitted in-memory store.** One command
still runs everything, and the domain rewards it: the audit trail's core
guarantee — *an encounter cannot exist without its trail record* — is a
transactional property, demonstrated by an integration test that forces the
audit write to fail and proves the encounter rolled back. An in-memory Map
behind an interface would make swappability and atomicity *claims*; the
repository layer over real SQL proves both. Restraint applied elsewhere: no
ORM, a ~60-line migration runner, and near-default connection-pool settings
(a size cap and a fail-fast connect timeout; no workload-based tuning of
pool sizing or statement timeouts — that's production work).

**Domain value-sets live in code, not DB constraints.** `encounter_type`
(and any future value-set) is TEXT in the schema; the allowed values are a
Zod enum. Vocabulary evolves without migrations — the trade-off is that the
DB won't defend against writers that bypass the API. Acceptable while the
API is the only writer; revisit if other services gain DB access.

**Data classification registry ("data coloring").** Every field is declared
`red` (PHI), `amber` (free text that may *contain* PHI), or `green`
(operational) in `src/lib/data-classification.ts` — one source of truth
that drives the logger. Logging is **whitelist-based**: green-only request
serializers (query strings stripped entirely — a `?patientId=` filter is
PHI), `safeLogPayload()` masks red/amber and marks unknown fields
`[UNCLASSIFIED]` (fail safe, but visibly), and pino redact paths derived
from the registry as a second net. The classification applies to *logs*:
API responses to authenticated callers are deliberate disclosures, governed
by auth + audit + result caps instead.

**API-key auth, hashed at rest.** Keys travel as bearer tokens inside TLS
(the transport HIPAA requires anyway) and are stored only as SHA-256
hashes — a DB/backup leak yields nothing usable. Plain SHA-256 (not
bcrypt/argon2) is deliberate: these are 192-bit random keys, not
low-entropy passwords; brute force is infeasible and per-request hashing
stays cheap. If the transport couldn't be trusted, the alternatives are
HMAC request signing (SigV4-style) or mTLS. Production would likely move
to JWT/OIDC for user-facing callers; API keys remain a sane
service-to-service baseline.

**Audit design.** Writes commit with their audit entry in one transaction;
reads *await* the trail entry before data is returned — no disclosure
without a record. List operations record one entry (query shape, incl.
`patientId` when filtered by it) rather than one per returned row — a
cost/completeness trade-off; per-row disclosure logging is the stricter
alternative. The trail itself contains patient ids, so reading it is a
disclosure too: `GET /audit/encounters` writes its own `audit.read` entry.

**Errors never leak.** Central handler; four branches (Zod → 400 with field
paths, HttpError → its status + public message, framework 4xx → generic
because parser errors quote request bodies, everything else → generic 500).
Public messages are a deliberate, reviewed set.

## Testing

```bash
npm test            # unit layer: real app + services over in-memory fakes, ~250ms
./scripts/test.sh   # + integration layer against a throwaway Postgres
                    #   (separate compose project, port 5433; destroyed after)
```

Strategy, the three critical tests (PHI-never-in-logs, leak-free errors,
audit atomicity), prioritized future tests, and deliberate non-goals:
**[TESTING.md](TESTING.md)**.

## How to extend

Each change class has a guided recipe under [`.claude/skills/`](.claude/skills)
— exact touch points, a checklist of the easy-to-forget steps, and a prove
step. They double as living architecture docs (and as executable guidance
for AI-assisted work: a Claude Code session in this repo picks them up
automatically).

| Change | Recipe | Touch points (summary) |
|---|---|---|
| New value in any value-set (e.g. encounter type) | [`add-value-set-value`](.claude/skills/add-value-set-value/SKILL.md) | one const array in `src/domain/` — no migration, by policy |
| New field on an entity | [`add-entity-field`](.claude/skills/add-entity-field/SKILL.md) | migration → **classification** → domain → repository → fakes → tests |
| New filter on a list | [`add-list-filter`](.claude/skills/add-list-filter/SKILL.md) | query schema → one `composeWhere` line → index consideration → tests |
| New endpoint / resource | [`add-endpoint`](.claude/skills/add-endpoint/SKILL.md) | domain → repository → service (**audit policy decision**) → route → wiring → tests |

The non-obvious rule: **every new field must be classified** red/amber/green
before it ships — unclassified fields log as `[UNCLASSIFIED]` rather than
leaking, and that marker in logs is the signal to fix the registry.

**Worked example:** the branch
[`test-enhancment-with-skills`](https://github.com/uridato/patient-encounter-api/tree/test-enhancment-with-skills)
exercises all four recipes at once — a FHIR-based prescriptions vertical
with full CRUD, an encounter medication list, a new filter, and a new
encounter type — with
[`medication-enhancment-report.md`](https://github.com/uridato/patient-encounter-api/blob/test-enhancment-with-skills/medication-enhancment-report.md)
on that branch mapping each skill invocation to its inputs, changes, and proof.

## What we deliberately left out

- **Authorization/scopes** — every valid key currently reads everything,
  including the audit trail. The 403 layer (compliance-only audit access,
  provider-patient relationships) is the first production requirement.
- **Update/delete endpoints** — not requested; `updated_at` and the
  append-only trail are ready for them.
- **ML-grade PHI detection in log text** — free-text error messages/stacks
  DO pass through a pattern-based `scrubText()` layer (SSN, email, phone,
  date, patient-id shapes) at the logger's `err` serializer — one choke
  point for every logged error. But regexes can't catch names or arbitrary
  prose; production adds dedicated detection (Presidio / Comprehend
  Medical) at log shipping.
- **Rate limiting, CORS, CI pipeline, key rotation endpoints** — standard,
  omitted for scope; none change the architecture.

## Production considerations

- **Transport:** TLS termination + HSTS; reject plain HTTP. (Local dev runs
  HTTP on localhost only.)
- **Authorization:** key scopes/roles; restrict `/audit/encounters` to
  compliance; provider–patient access rules in the service layer.
- **Secrets:** real secret manager for `DATABASE_URL`/keys; rotate API keys
  (table already supports `active=false`).
- **Data at rest:** disk/volume encryption; consider field-level encryption
  for `clinical_data`; the classification registry is the natural map of
  what escalates first (red → separate schema/roles, per-color keys,
  tokenized patient ids).
- **Logs:** ship through a scrubbing pipeline (see above); retain audit_log
  per HIPAA (6 years), partition by time, archive cold partitions.
- **Scale:** keyset pagination replaces offset when lists grow; read
  replicas are safe for encounters but audit writes stay on primary
  (read-auditing makes reads write).
- **Ops:** health/readiness probes (readiness should ping the DB),
  structured-log-based alerting on `internal_error` rate and on
  `[UNCLASSIFIED]` sightings, migration step in deploy pipeline.

## Development process & time

Built AI-assisted (as encouraged) with a human review gate on every commit:
each commit is one planned task, reviewed — diff and message — before
landing; several review rounds changed the design (error-handler
refactor, PHI-echo test hardening, generalizing the value-set policy,
extracting the SQL helpers). Roughly **2.5 focused hours** of build time
spread over a weekend: ~75 min core implementation (T1–T9 plumbing and
endpoints), ~35 min tests + testing docs, ~40 min README/docs, the rest
review-driven fixes.
