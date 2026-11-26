import { Module } from '@nestjs/common';
import { PrismaAuditTrail } from './infrastructure/persistence/prisma-audit-trail.js';
import { ClockModule } from '../shared/infrastructure/time/clock.module.js';
import { AuditEventsController } from './infrastructure/http/audit-events.controller.js';
import { AuditEventRepository } from './domain/ports/audit-event-repository.js';
import { PrismaAuditEventRepository } from './infrastructure/persistence/prisma-audit-event-repository.js';
import { ListAuditEventsUseCase } from './application/list-audit-events.use-case.js';

@Module({
  imports: [ClockModule],
  controllers: [AuditEventsController],
  providers: [
    ListAuditEventsUseCase,
    PrismaAuditTrail,
    {
      provide: AuditEventRepository,
      useClass: PrismaAuditEventRepository,
    },
  ],
  exports: [PrismaAuditTrail],
})
export class AuditModule {}
