import type {
  AuditEvent,
  AuditEventPage,
  AuditEventPageRequest,
} from '../models/audit-event.js';

export abstract class AuditEventRepository {
  abstract findPage(request: AuditEventPageRequest): Promise<AuditEventPage>;

  abstract findChainBatch(
    afterSequence: number | null,
    limit: number,
  ): Promise<AuditEvent[]>;
}
