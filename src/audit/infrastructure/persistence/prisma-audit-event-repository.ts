import { Injectable } from '@nestjs/common';
import type {
  AuditEvent,
  AuditEventPage,
  AuditEventPageRequest,
} from '../../domain/models/audit-event.js';
import { AuditEventRepository } from '../../domain/ports/audit-event-repository.js';
import { PrismaService } from '../../../shared/infrastructure/persistence/prisma/prisma.service.js';
import { toAuditEvent } from './audit-event-row.js';

@Injectable()
export class PrismaAuditEventRepository extends AuditEventRepository {
  constructor(private readonly prismaService: PrismaService) {
    super();
  }

  async findPage(request: AuditEventPageRequest): Promise<AuditEventPage> {
    const { filter, afterSequence, limit } = request;

    const rows = await this.prismaService.auditEvent.findMany({
      where: {
        sequence: afterSequence === null ? undefined : { lt: afterSequence },
        occurredAt: {
          gte: filter.occurredFrom,
          lte: filter.occurredTo,
        },
        actorId: filter.actorId,
        module: filter.module,
        action: filter.action,
      },
      orderBy: {
        sequence: 'desc',
      },
      take: limit + 1,
    });

    const hasNextPage = rows.length > limit;
    const pageRows = hasNextPage ? rows.slice(0, limit) : rows;

    return {
      items: pageRows.map(toAuditEvent),
      nextSequence: hasNextPage
        ? Number(pageRows[pageRows.length - 1].sequence)
        : null,
    };
  }

  async findChainBatch(
    afterSequence: number | null,
    limit: number,
  ): Promise<AuditEvent[]> {
    const rows = await this.prismaService.auditEvent.findMany({
      where: {
        sequence: afterSequence === null ? undefined : { gt: afterSequence },
      },
      orderBy: {
        sequence: 'asc',
      },
      take: limit,
    });

    return rows.map(toAuditEvent);
  }
}
