import type { AuditChainBreak, AuditEvent } from '../models/audit-event.js';
import { hashAuditEvent } from './hash-audit-event.js';

export const findFirstBrokenEvent = (
  events: readonly AuditEvent[],
  previousHash: string,
): AuditChainBreak | null => {
  let expectedPrevHash = previousHash;

  for (const event of events) {
    if (event.prevHash !== expectedPrevHash) {
      return {
        sequence: event.sequence,
        id: event.id,
        reason: 'PREV_HASH_MISMATCH',
      };
    }
    if (hashAuditEvent(event) !== event.hash) {
      return {
        sequence: event.sequence,
        id: event.id,
        reason: 'HASH_MISMATCH',
      };
    }
    expectedPrevHash = event.hash;
  }

  return null;
};
