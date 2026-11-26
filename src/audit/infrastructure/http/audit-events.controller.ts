import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import { ListAuditEventsUseCase } from '../../application/list-audit-events.use-case.js';
import { ListAuditEventsQueryDto } from './list-audit-events-query.dto.js';
import {
  decodeAuditEventCursor,
  encodeAuditEventCursor,
} from './audit-event-cursor.js';
import { Roles } from '../../../auth/infrastructure/security/roles.decorator.js';
import { Role } from '../../../auth/domain/models/role.js';

const DEFAULT_PAGE_SIZE = 20;
const toDate = (date: string | undefined): Date | undefined =>
  date === undefined ? undefined : new Date(date);

@Controller('audit-events')
export class AuditEventsController {
  constructor(
    private readonly listAuditEventsUseCase: ListAuditEventsUseCase,
  ) {}

  @Get()
  @Roles(Role.ADMIN, Role.CHECKER)
  @HttpCode(HttpStatus.OK)
  async list(@Query() query: ListAuditEventsQueryDto) {
    const page = await this.listAuditEventsUseCase.execute({
      filter: {
        module: query.module,
        actorId: query.actorId,
        action: query.action,
        occurredFrom: toDate(query.occurredFrom),
        occurredTo: toDate(query.occurredTo),
      },
      afterSequence:
        query.cursor === undefined
          ? null
          : decodeAuditEventCursor(query.cursor),
      limit:
        query.limit === undefined ? DEFAULT_PAGE_SIZE : Number(query.limit),
    });

    return {
      items: page.items,
      nextCursor:
        page.nextSequence === null
          ? null
          : encodeAuditEventCursor(page.nextSequence),
    };
  }
}
