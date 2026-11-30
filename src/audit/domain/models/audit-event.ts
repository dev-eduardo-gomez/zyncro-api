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

export type AuditChainBreakReason = 'HASH_MISMATCH' | 'PREV_HASH_MISMATCH';

export interface AuditChainBreak {
  readonly sequence: number;
  readonly id: string;
  readonly reason: AuditChainBreakReason;
}
