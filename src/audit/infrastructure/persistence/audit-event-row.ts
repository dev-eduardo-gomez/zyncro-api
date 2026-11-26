import type { AuditEvent as AuditEventRow } from '../../../generated/prisma/client.js';
import type {
  AuditDetails,
  AuditEvent,
} from '../../domain/models/audit-event.js';

export const toAuditEvent = (row: AuditEventRow): AuditEvent => {
  return {
    sequence: Number(row.sequence),
    id: row.id,
    occurredAt: row.occurredAt,
    actorId: row.actorId,
    module: row.module,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    details: row.details as AuditDetails,
    prevHash: row.prevHash,
    hash: row.hash,
  };
};
