import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaAuditTrail } from '../../src/audit/infrastructure/persistence/prisma-audit-trail.js';
import { Clock } from '../../src/shared/domain/ports/clock.js';
import { hashAuditEvent } from '../../src/audit/domain/services/hash-audit-event.js';
import { findFirstBrokenEvent } from '../../src/audit/domain/services/find-first-broken-event.js';
import {
  GENESIS_HASH,
  type AuditDetails,
  type AuditEvent,
  type NewAuditEvent,
} from '../../src/audit/domain/models/audit-event.js';

if (existsSync('.env')) process.loadEnvFile();

const NOW = new Date('2026-11-18T18:30:00.123Z');

class FixedClock extends Clock {
  now(): Date {
    return NOW;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('PrismaAuditTrail', () => {
  let prisma: PrismaService;
  let auditTrail: PrismaAuditTrail;
  const actorId = randomUUID();

  const paymentCreated = (amount: string): NewAuditEvent => ({
    actorId,
    module: 'invoices',
    action: 'payment.created',
    resourceType: 'Payment',
    resourceId: randomUUID(),
    details: { invoiceId: randomUUID(), amount },
  });

  const lastStoredHash = async (
    tx: Prisma.TransactionClient,
  ): Promise<string> => {
    await tx.$executeRaw`LOCK TABLE audit_events IN EXCLUSIVE MODE`;
    const last = await tx.auditEvent.findFirst({
      orderBy: { sequence: 'desc' },
    });
    return last === null ? GENESIS_HASH : last.hash;
  };

  const storedChain = async (): Promise<AuditEvent[]> => {
    const rows = await prisma.auditEvent.findMany({
      orderBy: { sequence: 'asc' },
    });
    return rows.map((row) => ({
      sequence: Number(row.sequence),
      id: row.id,
      occurredAt: row.occurredAt,
      actorId: row.actorId,
      module: row.module,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      details: row.details as AuditDetails,
      prevHash: row.prevHash,
      hash: row.hash,
    }));
  };

  beforeAll(() => {
    prisma = new PrismaService();
    auditTrail = new PrismaAuditTrail(new FixedClock());
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('links the new event to the last stored hash and seals it (R2)', async () => {
    const event = paymentCreated('100.00');
    const { previousHash, stored } = await prisma.$transaction(async (tx) => {
      const previousHash = await lastStoredHash(tx);
      const stored = await auditTrail.append(tx, event);
      return { previousHash, stored };
    });

    expect(stored).toEqual({
      ...event,
      sequence: expect.any(Number),
      id: expect.stringMatching(UUID),
      occurredAt: NOW,
      prevHash: previousHash,
      hash: expect.any(String),
    });
    const { sequence, hash, ...content } = stored;
    expect(hash).toBe(hashAuditEvent(content));
    expect(sequence).toBeGreaterThan(0);
  });

  it('stores exactly what it returns', async () => {
    const stored = await prisma.$transaction((tx) =>
      auditTrail.append(tx, paymentCreated('200.00')),
    );

    const chain = await storedChain();
    expect(chain.find((event) => event.id === stored.id)).toEqual(stored);
  });

  it('leaves no event when the surrounding transaction rolls back (R3)', async () => {
    const event = paymentCreated('300.00');
    const failure = new Error('the audited action failed');

    await expect(
      prisma.$transaction(async (tx) => {
        await auditTrail.append(tx, event);
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(
      await prisma.auditEvent.count({
        where: { resourceId: event.resourceId },
      }),
    ).toBe(0);
  });

  it('keeps the chain linear under concurrent writers (R4)', async () => {
    const events = ['1.00', '2.00', '3.00', '4.00', '5.00'].map(paymentCreated);

    const results = await Promise.allSettled(
      events.map((event) =>
        prisma.$transaction((tx) => auditTrail.append(tx, event)),
      ),
    );

    expect(results.map((result) => result.status)).toEqual(
      events.map(() => 'fulfilled'),
    );
    const written = results.map((result) =>
      result.status === 'fulfilled' ? result.value.sequence : 0,
    );
    const first = Math.min(...written);
    const last = Math.max(...written);
    const chain = await storedChain();
    const tailBefore = chain.filter((event) => event.sequence < first).at(-1);
    const stretch = chain.filter(
      (event) => event.sequence >= first && event.sequence <= last,
    );
    expect(
      findFirstBrokenEvent(stretch, tailBefore?.hash ?? GENESIS_HASH),
    ).toBeNull();
  });
});
