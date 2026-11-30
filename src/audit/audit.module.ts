import { Module } from '@nestjs/common';
import { PrismaAuditTrail } from './infrastructure/persistence/prisma-audit-trail.js';
import { ClockModule } from '../shared/infrastructure/time/clock.module.js';

@Module({
  imports: [ClockModule],
  providers: [PrismaAuditTrail],
  exports: [PrismaAuditTrail],
})
export class AuditModule {}
