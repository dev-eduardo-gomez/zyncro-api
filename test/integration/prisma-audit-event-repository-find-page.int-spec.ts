import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaAuditTrail } from '../../src/audit/infrastructure/persistence/prisma-audit-trail.js';
import { PrismaAuditEventRepository } from '../../src/audit/infrastructure/persistence/prisma-audit-event-repository.js';
import { Clock } from '../../src/shared/domain/ports/clock.js';
import type {
  AuditEvent,
  AuditEventFilter,
  AuditEventPage,
} from '../../src/audit/domain/models/audit-event.js';

if (existsSync('.env')) process.loadEnvFile();

const T0 = new Date('2026-11-20T10:00:00.000Z');
const SECOND_MS = 1_000;

class SettableClock extends Clock {
  current = T0;

  now(): Date {
    return this.current;
  }
}

describe('PrismaAuditEventRepository.findPage', () => {
  let prisma: PrismaService;
  let auditTrail: PrismaAuditTrail;
  let repository: PrismaAuditEventRepository;
  const clock = new SettableClock();
  const moduleName = `int-page-${Date.now()}`;

  const record = (
    actorId: string,
    {
      module = moduleName,
      action = 'payment.created',
      at = T0,
    }: { module?: string; action?: string; at?: Date } = {},
  ): Promise<AuditEvent> => {
    clock.current = at;
    return prisma.$transaction((tx) =>
      auditTrail.append(tx, {
        actorId,
        module,
        action,
        resourceType: 'Payment',
        resourceId: randomUUID(),
        details: { invoiceId: randomUUID(), amount: '100.00' },
      }),
    );
  };

  const recordMany = async (actorId: string, count: number) => {
    const events: AuditEvent[] = [];
    for (let i = 0; i < count; i += 1) events.push(await record(actorId));
    return events;
  };

  const secondsAfterT0 = (seconds: number) =>
    new Date(T0.getTime() + seconds * SECOND_MS);

  const firstPage = (filter: AuditEventFilter, limit = 10) =>
    repository.findPage({ filter, afterSequence: null, limit });

  const sequences = (page: AuditEventPage) =>
    page.items.map((item) => item.sequence);
  const newestFirst = (events: AuditEvent[]) =>
    events.map((event) => event.sequence).reverse();

  beforeAll(() => {
    prisma = new PrismaService();
    auditTrail = new PrismaAuditTrail(clock);
    repository = new PrismaAuditEventRepository(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('pages', () => {
    it('returns the matching events newest first, exactly as append stored them', async () => {
      const actorId = randomUUID();
      const events = await recordMany(actorId, 3);

      const page = await firstPage({ actorId });

      expect(page.items).toEqual([...events].reverse());
      expect(page.nextSequence).toBeNull();
    });

    it('returns nextSequence null when exactly `limit` events match', async () => {
      const actorId = randomUUID();
      await recordMany(actorId, 3);

      const page = await firstPage({ actorId }, 3);

      expect(page.items).toHaveLength(3);
      expect(page.nextSequence).toBeNull();
    });

    it('returns `limit` events and the sequence of the last one when more follow', async () => {
      const actorId = randomUUID();
      const events = await recordMany(actorId, 5);

      const page = await firstPage({ actorId }, 2);

      expect(sequences(page)).toEqual([events[4].sequence, events[3].sequence]);
      expect(page.nextSequence).toBe(events[3].sequence);
    });

    it('continues after `afterSequence` and visits every event exactly once', async () => {
      const actorId = randomUUID();
      const events = await recordMany(actorId, 5);

      const visited: number[] = [];
      let afterSequence: number | null = null;
      let pages = 0;
      do {
        const page: AuditEventPage = await repository.findPage({
          filter: { actorId },
          afterSequence,
          limit: 2,
        });
        visited.push(...sequences(page));
        afterSequence = page.nextSequence;
        pages += 1;
      } while (afterSequence !== null);

      expect(visited).toEqual(newestFirst(events));
      expect(pages).toBe(3);
    });

    it('neither repeats nor skips events when new ones are appended between pages', async () => {
      const actorId = randomUUID();
      const events = await recordMany(actorId, 4);

      const page1 = await firstPage({ actorId }, 2);
      const appendedMeanwhile = await record(actorId);
      const page2 = await repository.findPage({
        filter: { actorId },
        afterSequence: page1.nextSequence,
        limit: 2,
      });

      expect([...sequences(page1), ...sequences(page2)]).toEqual(
        newestFirst(events),
      );
      expect(sequences(page2)).not.toContain(appendedMeanwhile.sequence);
      expect(page2.nextSequence).toBeNull();
    });

    it('applies the filters before the limit, not to the page already cut', async () => {
      const actorId = randomUUID();
      const matching: AuditEvent[] = [];
      for (let i = 0; i < 3; i += 1) {
        matching.push(await record(actorId, { action: 'payment.created' }));
        await record(actorId, { action: 'invoice.cancelled' });
      }

      const page1 = await firstPage({ actorId, action: 'payment.created' }, 2);
      const page2 = await repository.findPage({
        filter: { actorId, action: 'payment.created' },
        afterSequence: page1.nextSequence,
        limit: 2,
      });

      expect(sequences(page1)).toEqual([
        matching[2].sequence,
        matching[1].sequence,
      ]);
      expect(sequences(page2)).toEqual([matching[0].sequence]);
      expect(page2.nextSequence).toBeNull();
    });
  });

  describe('filters', () => {
    it('filters by actor', async () => {
      const actorA = randomUUID();
      const actorB = randomUUID();
      const ofA = await record(actorA);
      await record(actorB);

      const page = await firstPage({ actorId: actorA });

      expect(sequences(page)).toEqual([ofA.sequence]);
    });

    it('filters by module', async () => {
      const actorId = randomUUID();
      const ofModule = await record(actorId, { module: moduleName });
      await record(actorId, { module: `${moduleName}-other` });

      const page = await firstPage({ actorId, module: moduleName });

      expect(sequences(page)).toEqual([ofModule.sequence]);
    });

    it('filters by action', async () => {
      const actorId = randomUUID();
      const created = await record(actorId, { action: 'payment.created' });
      await record(actorId, { action: 'invoice.cancelled' });

      const page = await firstPage({ actorId, action: 'payment.created' });

      expect(sequences(page)).toEqual([created.sequence]);
    });

    it('includes both ends of the occurredAt range', async () => {
      const actorId = randomUUID();
      await record(actorId, { at: secondsAfterT0(-1) });
      const from = await record(actorId, { at: secondsAfterT0(0) });
      const to = await record(actorId, { at: secondsAfterT0(10) });
      await record(actorId, { at: secondsAfterT0(11) });

      const page = await firstPage({
        actorId,
        occurredFrom: secondsAfterT0(0),
        occurredTo: secondsAfterT0(10),
      });

      expect(sequences(page)).toEqual([to.sequence, from.sequence]);
    });

    it('accepts an open-ended occurredAt range', async () => {
      const actorId = randomUUID();
      const earlier = await record(actorId, { at: secondsAfterT0(0) });
      await record(actorId, { at: secondsAfterT0(1) });

      const page = await firstPage({
        actorId,
        occurredTo: secondsAfterT0(0),
      });

      expect(sequences(page)).toEqual([earlier.sequence]);
    });

    it('combines every filter with AND', async () => {
      const actorId = randomUUID();
      const otherActorId = randomUUID();
      const match = {
        module: moduleName,
        action: 'payment.created',
        at: secondsAfterT0(5),
      };

      const expected = await record(actorId, match);
      await record(actorId, { ...match, module: `${moduleName}-other` });
      await record(actorId, { ...match, action: 'invoice.cancelled' });
      await record(actorId, { ...match, at: secondsAfterT0(60) });
      await record(otherActorId, match);

      const page = await firstPage({
        actorId,
        module: moduleName,
        action: 'payment.created',
        occurredFrom: secondsAfterT0(0),
        occurredTo: secondsAfterT0(10),
      });

      expect(sequences(page)).toEqual([expected.sequence]);
    });

    it('returns an empty page when nothing matches', async () => {
      const actorId = randomUUID();
      await record(actorId);

      const page = await firstPage({ actorId, action: 'nothing.matches' });

      expect(page).toEqual({ items: [], nextSequence: null });
    });
  });
});
