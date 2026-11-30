export const GENESIS_HASH = '0'.repeat(64);

export type AuditDetailValue =
  string | number | boolean | null | readonly AuditDetailValue[] | AuditDetails;

export interface AuditDetails {
  readonly [key: string]: AuditDetailValue;
}

export interface NewAuditEvent {
  readonly actorId: string;
  readonly module: string;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly details: AuditDetails;
}

export interface AuditEventContent extends NewAuditEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly prevHash: string;
}

export interface AuditEvent extends AuditEventContent {
  readonly sequence: number;
  readonly hash: string;
}

export interface AuditEventFilter {
  readonly module?: string;
  readonly actorId?: string;
  readonly action?: string;
  readonly occurredFrom?: Date;
  readonly occurredTo?: Date;
}

export interface AuditEventPageRequest {
  readonly filter: AuditEventFilter;
  readonly afterSequence: number | null;
  readonly limit: number;
}

export interface AuditEventPage {
  readonly items: AuditEvent[];
  readonly nextSequence: number | null;
}

export type AuditChainBreakReason = 'HASH_MISMATCH' | 'PREV_HASH_MISMATCH';

export interface AuditChainBreak {
  readonly sequence: number;
  readonly id: string;
  readonly reason: AuditChainBreakReason;
}

export interface AuditChainVerification {
  readonly valid: boolean;
  readonly checkedEvents: number;
  readonly firstBrokenEvent: AuditChainBreak | null;
}
