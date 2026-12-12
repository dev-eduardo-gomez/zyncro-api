import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaAuditTrail } from '../../src/audit/infrastructure/persistence/prisma-audit-trail.js';
import { PrismaAuditEventRepository } from '../../src/audit/infrastructure/persistence/prisma-audit-event-repository.js';
import { Clock } from '../../src/shared/domain/ports/clock.js';
import type { AuditEvent } from '../../src/audit/domain/models/audit-event.js';

if (existsSync('.env')) process.loadEnvFile();

class FixedClock extends Clock {
  now(): Date {
    return new Date('2026-11-30T10:00:00.000Z');
  }
}

describe('PrismaAuditEventRepository.findChainBatch', () => {
  let prisma: PrismaService;
  let auditTrail: PrismaAuditTrail;
  let repository: PrismaAuditEventRepository;
  let recorded: AuditEvent[];

  const record = (): Promise<AuditEvent> =>
    prisma.$transaction((tx) =>
      auditTrail.append(tx, {
        actorId: randomUUID(),
        module: 'int-chain-batch',
        action: 'payment.created',
        resourceType: 'Payment',
        resourceId: randomUUID(),
        details: { invoiceId: randomUUID(), amount: '100.00' },
      }),
    );

  const sequences = (events: AuditEvent[]) =>
    events.map((event) => event.sequence);

  beforeAll(async () => {
    prisma = new PrismaService();
    auditTrail = new PrismaAuditTrail(new FixedClock());
    repository = new PrismaAuditEventRepository(prisma);
    recorded = [];
    for (let index = 0; index < 3; index += 1) recorded.push(await record());
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns the events after the given sequence, oldest first', async () => {
    const batch = await repository.findChainBatch(
      recorded[0].sequence - 1,
      1_000,
    );

    expect(sequences(batch)).toEqual(
      [...sequences(batch)].sort((a, b) => a - b),
    );
    expect(batch.every((event) => event.sequence >= recorded[0].sequence)).toBe(
      true,
    );
    const recordedIds = new Set(recorded.map((event) => event.id));
    expect(batch.filter((event) => recordedIds.has(event.id))).toEqual(
      recorded,
    );
  });

  it('excludes the event at the given sequence', async () => {
    const [first] = await repository.findChainBatch(recorded[0].sequence, 1);

    expect(first.sequence).toBeGreaterThan(recorded[0].sequence);
  });

  it('returns at most limit events', async () => {
    const batch = await repository.findChainBatch(recorded[0].sequence - 1, 2);

    expect(batch).toHaveLength(2);
    expect(batch[0]).toEqual(recorded[0]);
  });

  it('starts from the first event of the chain without a sequence', async () => {
    const oldest = await prisma.auditEvent.findFirstOrThrow({
      orderBy: { sequence: 'asc' },
      select: { sequence: true },
    });

    const batch = await repository.findChainBatch(null, 1);

    expect(sequences(batch)).toEqual([Number(oldest.sequence)]);
  });

  it('returns an empty batch past the end of the chain', async () => {
    const newest = await prisma.auditEvent.findFirstOrThrow({
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });

    const batch = await repository.findChainBatch(
      Number(newest.sequence) + 1_000_000,
      10,
    );

    expect(batch).toEqual([]);
  });
});
