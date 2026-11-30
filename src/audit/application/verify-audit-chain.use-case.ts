import { Injectable } from '@nestjs/common';
import { AuditEventRepository } from '../domain/ports/audit-event-repository.js';
import { findFirstBrokenEvent } from '../domain/services/find-first-broken-event.js';
import {
  GENESIS_HASH,
  type AuditChainVerification,
} from '../domain/models/audit-event.js';

export const AUDIT_CHAIN_BATCH_SIZE = 500;

@Injectable()
export class VerifyAuditChainUseCase {
  constructor(private readonly auditEventRepository: AuditEventRepository) {}

  async execute(): Promise<AuditChainVerification> {
    let previousHash = GENESIS_HASH;
    let afterSequence: number | null = null;
    let checkedEvents = 0;

    for (;;) {
      const batch = await this.auditEventRepository.findChainBatch(
        afterSequence,
        AUDIT_CHAIN_BATCH_SIZE,
      );
      if (batch.length === 0) {
        return { valid: true, checkedEvents, firstBrokenEvent: null };
      }

      const brokenEvent = findFirstBrokenEvent(batch, previousHash);
      if (brokenEvent !== null) {
        const checkedInBatch =
          batch.findIndex((event) => event.id === brokenEvent.id) + 1;
        return {
          valid: false,
          checkedEvents: checkedEvents + checkedInBatch,
          firstBrokenEvent: brokenEvent,
        };
      }

      checkedEvents += batch.length;
      const lastEvent = batch[batch.length - 1];
      previousHash = lastEvent.hash;
      afterSequence = lastEvent.sequence;
    }
  }
}
