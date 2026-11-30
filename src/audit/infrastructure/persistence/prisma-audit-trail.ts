import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { Clock } from '../../../shared/domain/ports/clock.js';
import {
  type AuditDetails,
  type AuditEventContent,
  GENESIS_HASH,
  type AuditEvent,
  type NewAuditEvent,
} from '../../domain/models/audit-event.js';
import { randomUUID } from 'node:crypto';
import { hashAuditEvent } from '../../domain/services/hash-audit-event.js';

@Injectable()
export class PrismaAuditTrail {
  constructor(private readonly clock: Clock) {}

  async append(
    tx: Prisma.TransactionClient,
    event: NewAuditEvent,
  ): Promise<AuditEvent> {
    await tx.$executeRaw`LOCK TABLE audit_events IN EXCLUSIVE MODE;`;

    const last = await tx.auditEvent.findFirst({
      select: { hash: true },
      orderBy: { sequence: 'desc' },
    });

    const prevHash = last === null ? GENESIS_HASH : last.hash;

    const content: AuditEventContent = {
      ...event,
      id: randomUUID(),
      occurredAt: this.clock.now(),
      prevHash,
    };

    const hash = hashAuditEvent(content);

    const created = await tx.auditEvent.create({
      data: {
        ...content,
        hash,
      },
    });

    return {
      sequence: Number(created.sequence),
      id: created.id,
      occurredAt: created.occurredAt,
      actorId: created.actorId,
      module: created.module,
      action: created.action,
      resourceType: created.resourceType,
      resourceId: created.resourceId,
      details: created.details as AuditDetails,
      prevHash: created.prevHash,
      hash: created.hash,
    };
  }
}
