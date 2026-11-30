import type {
  AuditEventPage,
  AuditEventPageRequest,
} from '../models/audit-event.js';

export abstract class AuditEventRepository {
  abstract findPage(request: AuditEventPageRequest): Promise<AuditEventPage>;
}
