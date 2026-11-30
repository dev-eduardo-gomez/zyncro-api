import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { IsAuditEventCursor } from './audit-event-cursor.js';
import { Type } from 'class-transformer';

const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const DATE_MESSAGE =
  '$property must be a date-time like 2026-11-01T00:00:00.000Z';

export class ListAuditEventsQueryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  module?: string;

  @IsOptional()
  @IsUUID()
  actorId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  action?: string;

  @IsOptional()
  @Matches(DATE_TIME, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  occurredFrom?: string;

  @IsOptional()
  @Matches(DATE_TIME, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  occurredTo?: string;

  @IsOptional()
  @IsAuditEventCursor()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
