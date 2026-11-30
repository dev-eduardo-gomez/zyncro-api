import { createHash } from 'node:crypto';
import { hashAuditEvent } from './hash-audit-event.js';
import { canonicalizeAuditEvent } from './canonicalize-audit-event.js';
import { GENESIS_HASH, type AuditEventContent } from '../models/audit-event.js';

const paymentCreated: AuditEventContent = {
  id: '3b241101-e2bb-4255-8caf-4136c566a962',
  occurredAt: new Date('2026-11-14T18:00:00.000Z'),
  actorId: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80',
  module: 'invoices',
  action: 'payment.created',
  resourceType: 'Payment',
  resourceId: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
  details: {
    invoiceId: '8f14e45f-ceea-467f-a0e6-1b3c4d5e6f70',
    amount: '1160.00',
  },
  prevHash: GENESIS_HASH,
};

const sha256Hex = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

describe('hashAuditEvent', () => {
  it('is the SHA-256 of prevHash followed by the canonical text (R2)', () => {
    expect(hashAuditEvent(paymentCreated)).toBe(
      sha256Hex(GENESIS_HASH + canonicalizeAuditEvent(paymentCreated)),
    );
  });

  it('is 64 lowercase hex characters', () => {
    expect(hashAuditEvent(paymentCreated)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when a detail changes', () => {
    const altered: AuditEventContent = {
      ...paymentCreated,
      details: { ...paymentCreated.details, amount: '1160.01' },
    };

    expect(hashAuditEvent(altered)).not.toBe(hashAuditEvent(paymentCreated));
  });

  it('changes when prevHash changes', () => {
    const relinked: AuditEventContent = {
      ...paymentCreated,
      prevHash: 'a'.repeat(64),
    };

    expect(hashAuditEvent(relinked)).not.toBe(hashAuditEvent(paymentCreated));
  });
});
