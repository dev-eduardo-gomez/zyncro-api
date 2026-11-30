import { canonicalizeAuditEvent } from './canonicalize-audit-event.js';
import {
  GENESIS_HASH,
  type AuditEvent,
  type AuditEventContent,
} from '../models/audit-event.js';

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
    appliedAmount: '1160.00',
    creditAmount: '0.00',
  },
  prevHash: GENESIS_HASH,
};

describe('canonicalizeAuditEvent', () => {
  it('writes the event as compact JSON with sorted keys and the date in ISO UTC', () => {
    expect(canonicalizeAuditEvent(paymentCreated)).toBe(
      '{"action":"payment.created",' +
        '"actorId":"9c5b94b1-35ad-49bb-b118-8e8fc24abf80",' +
        '"details":{"amount":"1160.00","appliedAmount":"1160.00","creditAmount":"0.00","invoiceId":"8f14e45f-ceea-467f-a0e6-1b3c4d5e6f70"},' +
        '"id":"3b241101-e2bb-4255-8caf-4136c566a962",' +
        '"module":"invoices",' +
        '"occurredAt":"2026-11-14T18:00:00.000Z",' +
        `"prevHash":"${GENESIS_HASH}",` +
        '"resourceId":"7d444840-9dc0-11d1-b245-5ffdce74fad2",' +
        '"resourceType":"Payment"}',
    );
  });

  it('gives the same text whatever order the keys were written in', () => {
    const reordered: AuditEventContent = {
      prevHash: paymentCreated.prevHash,
      details: {
        creditAmount: '0.00',
        invoiceId: '8f14e45f-ceea-467f-a0e6-1b3c4d5e6f70',
        appliedAmount: '1160.00',
        amount: '1160.00',
      },
      resourceId: paymentCreated.resourceId,
      resourceType: paymentCreated.resourceType,
      action: paymentCreated.action,
      module: paymentCreated.module,
      actorId: paymentCreated.actorId,
      occurredAt: paymentCreated.occurredAt,
      id: paymentCreated.id,
    };

    expect(canonicalizeAuditEvent(reordered)).toBe(
      canonicalizeAuditEvent(paymentCreated),
    );
  });

  it('sorts keys at every nesting level, including objects inside arrays', () => {
    const nested: AuditEventContent = {
      ...paymentCreated,
      details: {
        lines: [{ total: '10.00', sku: 'A-1' }],
        payer: { name: 'Acme', bank: { code: '002', account: '1234' } },
      },
    };

    expect(canonicalizeAuditEvent(nested)).toContain(
      '"details":{"lines":[{"sku":"A-1","total":"10.00"}],' +
        '"payer":{"bank":{"account":"1234","code":"002"},"name":"Acme"}}',
    );
  });

  it('keeps the order of array items', () => {
    const withArray: AuditEventContent = {
      ...paymentCreated,
      details: { tags: ['b', 'a', 'c'] },
    };

    expect(canonicalizeAuditEvent(withArray)).toContain(
      '"details":{"tags":["b","a","c"]}',
    );
  });

  it('leaves sequence and hash out of the text', () => {
    const stored: AuditEvent = {
      ...paymentCreated,
      sequence: 7,
      hash: 'f'.repeat(64),
    };

    expect(canonicalizeAuditEvent(stored)).toBe(
      canonicalizeAuditEvent(paymentCreated),
    );
  });
});
