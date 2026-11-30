import { findFirstBrokenEvent } from './find-first-broken-event.js';
import { hashAuditEvent } from './hash-audit-event.js';
import {
  GENESIS_HASH,
  type AuditEvent,
  type NewAuditEvent,
} from '../models/audit-event.js';

const paymentCreated = (amount: string): NewAuditEvent => ({
  actorId: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80',
  module: 'invoices',
  action: 'payment.created',
  resourceType: 'Payment',
  resourceId: `payment-${amount}`,
  details: { amount },
});

const buildChain = (amounts: readonly string[]): AuditEvent[] => {
  const chain: AuditEvent[] = [];
  let prevHash = GENESIS_HASH;
  amounts.forEach((amount, index) => {
    const content = {
      ...paymentCreated(amount),
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      occurredAt: new Date(Date.UTC(2026, 10, 14, 18, index)),
      prevHash,
    };
    const hash = hashAuditEvent(content);
    chain.push({ ...content, sequence: index + 1, hash });
    prevHash = hash;
  });
  return chain;
};

describe('findFirstBrokenEvent', () => {
  it('finds nothing in an empty segment', () => {
    expect(findFirstBrokenEvent([], GENESIS_HASH)).toBeNull();
  });

  it('finds nothing in an intact chain from the genesis event', () => {
    const chain = buildChain(['100.00', '200.00', '300.00']);

    expect(findFirstBrokenEvent(chain, GENESIS_HASH)).toBeNull();
  });

  it('reports an event whose content was altered after it was hashed', () => {
    const chain = buildChain(['100.00', '200.00', '300.00']);
    const tampered = chain.map((event) =>
      event.sequence === 2
        ? { ...event, details: { amount: '999.00' } }
        : event,
    );

    expect(findFirstBrokenEvent(tampered, GENESIS_HASH)).toEqual({
      sequence: 2,
      id: chain[1].id,
      reason: 'HASH_MISMATCH',
    });
  });

  it('reports the event right after a removed one', () => {
    const chain = buildChain(['100.00', '200.00', '300.00']);
    const withGap = [chain[0], chain[2]];

    expect(findFirstBrokenEvent(withGap, GENESIS_HASH)).toEqual({
      sequence: 3,
      id: chain[2].id,
      reason: 'PREV_HASH_MISMATCH',
    });
  });

  it('reports only the first break when there are several', () => {
    const chain = buildChain(['100.00', '200.00', '300.00', '400.00']);
    const tampered = chain.map((event) =>
      event.sequence >= 2 ? { ...event, details: { amount: '0.01' } } : event,
    );

    expect(findFirstBrokenEvent(tampered, GENESIS_HASH)).toEqual({
      sequence: 2,
      id: chain[1].id,
      reason: 'HASH_MISMATCH',
    });
  });

  it('checks a later segment against the hash of the event before it', () => {
    const chain = buildChain(['100.00', '200.00', '300.00', '400.00']);
    const secondBatch = chain.slice(2);

    expect(findFirstBrokenEvent(secondBatch, chain[1].hash)).toBeNull();
  });

  it('reports the first event of a segment that does not link to the given hash', () => {
    const chain = buildChain(['100.00', '200.00', '300.00', '400.00']);
    const secondBatch = chain.slice(2);

    expect(findFirstBrokenEvent(secondBatch, chain[0].hash)).toEqual({
      sequence: 3,
      id: chain[2].id,
      reason: 'PREV_HASH_MISMATCH',
    });
  });

  it('reports PREV_HASH_MISMATCH when an event breaks both its link and its content', () => {
    const chain = buildChain(['100.00', '200.00', '300.00']);
    const tampered = chain.map((event) =>
      event.sequence === 2 ? { ...event, prevHash: 'b'.repeat(64) } : event,
    );

    expect(findFirstBrokenEvent(tampered, GENESIS_HASH)).toEqual({
      sequence: 2,
      id: chain[1].id,
      reason: 'PREV_HASH_MISMATCH',
    });
  });

  it('reports a genesis event that does not point to 64 zeros', () => {
    const chain = buildChain(['100.00']);
    const first = { ...chain[0], prevHash: 'a'.repeat(64) };
    const rehashed = { ...first, hash: hashAuditEvent(first) };

    expect(findFirstBrokenEvent([rehashed], GENESIS_HASH)).toEqual({
      sequence: 1,
      id: chain[0].id,
      reason: 'PREV_HASH_MISMATCH',
    });
  });
});
