import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../app.js';
import { sha256Hex, type Actor } from '../plugins/auth.js';
import type { Encounter } from '../domain/encounter.js';
import type { Prescription } from '../domain/prescription.js';
import type { EncounterRepository } from '../repositories/encounter-repository.js';
import type { PrescriptionRepository } from '../repositories/prescription-repository.js';
import type { AuditRepository } from '../repositories/audit-repository.js';
import type { AuditRecord, NewAuditEntry } from '../domain/audit.js';
import type { Queryable } from '../lib/db.js';

export const TEST_API_KEY = 'pek_test_0123456789abcdef';

export const TEST_ACTOR: Actor = { providerId: 'prov-test-1', keyName: 'test-key' };

/** In-memory EncounterRepository with the store exposed for assertions. */
export function makeInMemoryEncounterRepository(): EncounterRepository & {
  store: Map<string, Encounter>;
} {
  const store = new Map<string, Encounter>();
  return {
    store,
    async insert(input, createdBy) {
      const now = new Date().toISOString();
      const encounter: Encounter = {
        encounterId: randomUUID(),
        patientId: input.patientId,
        providerId: input.providerId,
        encounterDate: new Date(input.encounterDate).toISOString(),
        encounterType: input.encounterType,
        clinicalData: input.clinicalData,
        prescriptionIds: input.prescriptionIds,
        metadata: { createdAt: now, updatedAt: now, createdBy },
      };
      store.set(encounter.encounterId, encounter);
      return encounter;
    },

    async findById(encounterId) {
      return store.get(encounterId) ?? null;
    },

    async list(query) {
      return [...store.values()]
        .filter((e) => !query.patientId || e.patientId === query.patientId)
        .filter((e) => !query.providerId || e.providerId === query.providerId)
        .filter((e) => !query.prescriptionId || e.prescriptionIds.includes(query.prescriptionId))
        .filter((e) => !query.from || e.encounterDate >= new Date(query.from).toISOString())
        .filter((e) => !query.to || e.encounterDate <= new Date(query.to).toISOString())
        .sort((a, b) => b.encounterDate.localeCompare(a.encounterDate))
        .slice(query.offset, query.offset + query.limit);
    },
  };
}

/** In-memory PrescriptionRepository mirroring the SQL semantics. */
export function makeInMemoryPrescriptionRepository(): PrescriptionRepository & {
  store: Map<string, Prescription>;
} {
  const store = new Map<string, Prescription>();
  return {
    store,
    async insert(input, createdBy) {
      const now = new Date().toISOString();
      const prescription: Prescription = {
        prescriptionId: randomUUID(),
        patientId: input.patientId,
        providerId: input.providerId,
        medicationCode: input.medicationCode,
        medicationDisplay: input.medicationDisplay,
        status: input.status,
        dosageText: input.dosageText,
        refillsAllowed: input.refillsAllowed,
        authoredOn: new Date(input.authoredOn).toISOString(),
        metadata: { createdAt: now, updatedAt: now, createdBy },
      };
      store.set(prescription.prescriptionId, prescription);
      return prescription;
    },

    async findById(prescriptionId) {
      return store.get(prescriptionId) ?? null;
    },

    async list(query) {
      return [...store.values()]
        .filter((r) => !query.patientId || r.patientId === query.patientId)
        .filter((r) => !query.providerId || r.providerId === query.providerId)
        .filter((r) => !query.status || r.status === query.status)
        .sort((a, b) => b.authoredOn.localeCompare(a.authoredOn))
        .slice(query.offset, query.offset + query.limit);
    },

    async update(prescriptionId, patch) {
      const existing = store.get(prescriptionId);
      if (!existing) return null;
      const updated: Prescription = {
        ...existing,
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.dosageText !== undefined ? { dosageText: patch.dosageText } : {}),
        ...(patch.refillsAllowed !== undefined ? { refillsAllowed: patch.refillsAllowed } : {}),
        metadata: { ...existing.metadata, updatedAt: new Date().toISOString() },
      };
      store.set(prescriptionId, updated);
      return updated;
    },

    async delete(prescriptionId) {
      const existing = store.get(prescriptionId);
      if (!existing) return null;
      store.delete(prescriptionId);
      return existing;
    },
  };
}

/** In-memory AuditRepository with entries exposed for assertions. */
export function makeInMemoryAuditRepository(): AuditRepository & {
  entries: NewAuditEntry[];
} {
  const entries: NewAuditEntry[] = [];
  return {
    entries,
    async insert(entry) {
      entries.push(entry);
    },
    async list(query) {
      const records: AuditRecord[] = entries.map((e, i) => ({
        id: i + 1,
        actor: e.actor,
        action: e.action,
        resourceType: e.resourceType,
        resourceId: e.resourceId ?? null,
        patientId: e.patientId ?? null,
        requestId: e.requestId,
        occurredAt: new Date().toISOString(),
      }));
      return records.reverse().slice(query.offset, query.offset + query.limit);
    },
  };
}

/**
 * In-memory AppDeps for unit tests: one known API key resolving to
 * TEST_ACTOR, everything else rejected; encounters held in a Map.
 * runInTransaction has no transactional semantics over the fakes — that
 * atomicity is covered by the integration tests (T10).
 */
export function makeTestDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const knownHash = sha256Hex(TEST_API_KEY);
  return {
    apiKeyLookup: async (hash) => (hash === knownHash ? TEST_ACTOR : null),
    encounterRepository: makeInMemoryEncounterRepository(),
    prescriptionRepository: makeInMemoryPrescriptionRepository(),
    auditRepository: makeInMemoryAuditRepository(),
    runInTransaction: async (fn) => fn(undefined as unknown as Queryable),
    ...overrides,
  };
}
