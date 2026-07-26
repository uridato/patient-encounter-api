-- Encounters carry a medication list: references to prescriptions written
-- or reviewed during the encounter. text[] (not a join table) keeps the
-- read path simple at this scale; GIN index serves the any-match filter
-- (GET /encounters?prescriptionId=...). No FK — arrays can't reference;
-- referential integrity is an application concern, documented trade-off.

alter table encounters add column prescription_ids text[] not null default '{}';

create index idx_encounters_prescription_ids on encounters using gin (prescription_ids);
