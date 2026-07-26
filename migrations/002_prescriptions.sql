-- Prescriptions, modeled on a pragmatic subset of HL7 FHIR
-- MedicationRequest: medication as an RxNorm code + display text, a status
-- value-set, free-text dosage instruction, refill allowance, authoredOn.
-- Same schema-wide policy as encounters: value-sets (status) are TEXT here,
-- enforced by Zod at the boundary.

create table prescriptions (
  prescription_id    uuid primary key default gen_random_uuid(),
  patient_id         text not null,
  provider_id        text not null,          -- prescriber (FHIR: requester)
  medication_code    text not null,          -- RxNorm code (FHIR: medicationCodeableConcept.coding.code)
  medication_display text not null,          -- human-readable name
  status             text not null,          -- FHIR MedicationRequest.status subset
  dosage_text        text not null default '', -- FHIR: dosageInstruction[0].text
  refills_allowed    int  not null default 0,  -- FHIR: dispenseRequest.numberOfRepeatsAllowed
  authored_on        timestamptz not null,     -- FHIR: authoredOn
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         text not null
);

create index idx_prescriptions_patient_id on prescriptions (patient_id);
create index idx_prescriptions_provider_id on prescriptions (provider_id);
