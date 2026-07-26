-- Core schema: encounters (PHI), audit_log (PHI by linkage), api_keys.
--
-- Schema-wide policy: domain value-sets (encounter_type here, and any future
-- ones) are TEXT, enforced by Zod at the API boundary rather than by DB
-- enums/CHECK constraints. Vocabulary evolves in code without migrations;
-- the trade-off is that the DB does not defend against writers that bypass
-- the API. Documented in the README.

create table encounters (
  encounter_id   uuid primary key default gen_random_uuid(),
  patient_id     text not null,
  provider_id    text not null,
  encounter_date timestamptz not null,
  encounter_type text not null,
  clinical_data  jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     text not null
);

create index idx_encounters_patient_id on encounters (patient_id);
create index idx_encounters_provider_id on encounters (provider_id);
create index idx_encounters_encounter_date on encounters (encounter_date);

-- Append-only access trail: who touched whose data, when, doing what.
-- Contains patient_id, so this table is as sensitive as the data it guards.
create table audit_log (
  id            bigint generated always as identity primary key,
  actor         text not null,          -- provider_id resolved from the API key
  action        text not null,          -- encounter.create | encounter.read | encounter.list | audit.read
  resource_type text not null,
  resource_id   text,
  patient_id    text,
  request_id    text not null,
  occurred_at   timestamptz not null default now()
);

create index idx_audit_log_occurred_at on audit_log (occurred_at);

-- Keys are stored only as SHA-256 hashes; the plaintext key exists nowhere.
create table api_keys (
  key_hash    text primary key,
  name        text not null,
  provider_id text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
