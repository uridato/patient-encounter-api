import { z } from 'zod';

export const AUDIT_ACTIONS = [
  'encounter.create',
  'encounter.read',
  'encounter.list',
  'prescription.create',
  'prescription.read',
  'prescription.list',
  'prescription.update',
  'prescription.delete',
  'audit.read',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** What gets written when PHI is touched. */
export interface NewAuditEntry {
  actor: string;
  action: AuditAction;
  resourceType: 'encounter' | 'prescription' | 'audit_log';
  resourceId?: string;
  patientId?: string;
  requestId: string;
}

/**
 * A stored trail record as returned by GET /audit/encounters.
 *
 * Note: patientId here IS PHI. The "PHI-free" guarantee applies to LOGS
 * (an uncontrolled sink); API responses are deliberate disclosures to
 * authenticated callers, governed by auth + auditing + result caps — and
 * the trail needs patient linkage to answer "who accessed whose data".
 * Production hardening: restrict this endpoint to a compliance/admin key
 * scope (the reserved 403 layer). See README.
 */
export interface AuditRecord {
  id: number;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  patientId: string | null;
  requestId: string;
  occurredAt: string;
}

export const ListAuditQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListAuditQuery = z.infer<typeof ListAuditQuerySchema>;
