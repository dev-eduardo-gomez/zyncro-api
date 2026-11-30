import { Injectable } from '@nestjs/common';
import { AuditEventRepository } from '../domain/ports/audit-event-repository.js';
import type {
  AuditEventPage,
  AuditEventPageRequest,
} from '../domain/models/audit-event.js';

@Injectable()
export class ListAuditEventsUseCase {
  constructor(private readonly auditEventRepository: AuditEventRepository) {}

  execute(request: AuditEventPageRequest): Promise<AuditEventPage> {
    return this.auditEventRepository.findPage(request);
  }
}
