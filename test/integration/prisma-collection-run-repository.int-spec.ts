import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaCollectionRunRepository } from '../../src/collections/infrastructure/persistence/prisma-collection-run-repository.js';
import { CollectionRunInProgress } from '../../src/collections/domain/errors/collection-run-in-progress.error.js';

if (existsSync('.env')) process.loadEnvFile();

const STARTED_AT = new Date('2001-01-01T02:00:00.000Z');
const FINISHED_AT = new Date('2001-01-01T02:05:00.000Z');

describe('PrismaCollectionRunRepository, solved rung by rung from top to bottom', () => {
  let prisma: PrismaService;
  let repository: PrismaCollectionRunRepository;

  const ownedRuns = { startedAt: STARTED_AT };

  const rowOf = (id: string) =>
    prisma.collectionRun.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    prisma = new PrismaService();
    repository = new PrismaCollectionRunRepository(prisma);
    const running = await prisma.collectionRun.count({
      where: { runningLock: true },
    });
    if (running > 0) {
      throw new Error(
        'A collection run is RUNNING in this database. Close it before running these tests, because only one run can hold the lock.',
      );
    }
  });

  afterEach(async () => {
    await prisma.collectionRun.deleteMany({ where: ownedRuns });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('rung 1: start(trigger, startedAt) creates the row with collectionRun.create and maps it to the domain model', () => {
    it.each(['MANUAL', 'SCHEDULED'] as const)(
      'returns a RUNNING %s run, with no finish date or result yet',
      async (trigger) => {
        const run = await repository.start(trigger, STARTED_AT);

        expect(run).toEqual({
          id: expect.any(String),
          trigger,
          status: 'RUNNING',
          startedAt: STARTED_AT,
          finishedAt: null,
          result: null,
        });
      },
    );

    it('stores the run holding the lock, so no other run can start meanwhile (R3)', async () => {
      const run = await repository.start('MANUAL', STARTED_AT);

      expect(await rowOf(run.id)).toMatchObject({
        status: 'RUNNING',
        runningLock: true,
      });
    });
  });

  describe('rung 2: complete(id, result, finishedAt) updates the row to COMPLETED, stores the counters and sets runningLock to null', () => {
    it('stores the result and the finish date, and releases the lock', async () => {
      const run = await repository.start('SCHEDULED', STARTED_AT);

      await repository.complete(
        run.id,
        { invoicesChecked: 12, markedOverdue: 3, remindersQueued: 5 },
        FINISHED_AT,
      );

      expect(await rowOf(run.id)).toMatchObject({
        status: 'COMPLETED',
        runningLock: null,
        finishedAt: FINISHED_AT,
        invoicesChecked: 12,
        markedOverdue: 3,
        remindersQueued: 5,
      });
    });
  });

  describe('rung 3: fail(id, finishedAt) updates the row to FAILED and sets runningLock to null, without counters', () => {
    it('stores the finish date and releases the lock', async () => {
      const run = await repository.start('MANUAL', STARTED_AT);

      await repository.fail(run.id, FINISHED_AT);

      expect(await rowOf(run.id)).toMatchObject({
        status: 'FAILED',
        runningLock: null,
        finishedAt: FINISHED_AT,
        invoicesChecked: null,
        markedOverdue: null,
        remindersQueued: null,
      });
    });
  });

  describe('rung 4: in start(), catch the P2002 unique error on runningLock and throw CollectionRunInProgress (R3)', () => {
    it('rejects a second run while the first one is RUNNING and stores nothing', async () => {
      await repository.start('SCHEDULED', STARTED_AT);

      await expect(repository.start('MANUAL', STARTED_AT)).rejects.toThrow(
        CollectionRunInProgress,
      );

      expect(await prisma.collectionRun.count({ where: ownedRuns })).toBe(1);
    });

    it('rethrows errors that do not come from the lock unchanged', async () => {
      await expect(
        repository.start('HOURLY' as never, STARTED_AT),
      ).rejects.not.toThrow(CollectionRunInProgress);
    });
  });

  describe('rung 5: nothing new, the lock released by complete() or fail() lets the next run start', () => {
    it('starts a new run after the previous one ended COMPLETED', async () => {
      const first = await repository.start('SCHEDULED', STARTED_AT);
      await repository.complete(
        first.id,
        { invoicesChecked: 0, markedOverdue: 0, remindersQueued: 0 },
        FINISHED_AT,
      );

      await expect(
        repository.start('MANUAL', STARTED_AT),
      ).resolves.toMatchObject({ status: 'RUNNING' });
    });

    it('starts a new run after the previous one ended FAILED', async () => {
      const first = await repository.start('MANUAL', STARTED_AT);
      await repository.fail(first.id, FINISHED_AT);

      await expect(
        repository.start('SCHEDULED', STARTED_AT),
      ).resolves.toMatchObject({ status: 'RUNNING' });
    });
  });

  describe('rung 6: nothing new, the unique runningLock decides between two runs that start at the same time (R3)', () => {
    it('lets exactly one of two concurrent start() calls win', async () => {
      const outcomes = await Promise.allSettled([
        repository.start('MANUAL', STARTED_AT),
        repository.start('SCHEDULED', STARTED_AT),
      ]);

      const won = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const lost = outcomes.filter((outcome) => outcome.status === 'rejected');
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect(lost[0].reason).toBeInstanceOf(CollectionRunInProgress);
      expect(await prisma.collectionRun.count({ where: ownedRuns })).toBe(1);
    });
  });

  describe('rung 7: findById(id) reads the row with collectionRun.findUnique and maps it with the same toDomain', () => {
    it('returns a RUNNING run without a finish date or result', async () => {
      const run = await repository.start('MANUAL', STARTED_AT);

      expect(await repository.findById(run.id)).toEqual({
        id: run.id,
        trigger: 'MANUAL',
        status: 'RUNNING',
        startedAt: STARTED_AT,
        finishedAt: null,
        result: null,
      });
    });

    it('returns a COMPLETED run with its finish date and result', async () => {
      const run = await repository.start('SCHEDULED', STARTED_AT);
      await repository.complete(
        run.id,
        { invoicesChecked: 7, markedOverdue: 1, remindersQueued: 2 },
        FINISHED_AT,
      );

      expect(await repository.findById(run.id)).toEqual({
        id: run.id,
        trigger: 'SCHEDULED',
        status: 'COMPLETED',
        startedAt: STARTED_AT,
        finishedAt: FINISHED_AT,
        result: { invoicesChecked: 7, markedOverdue: 1, remindersQueued: 2 },
      });
    });
  });

  describe('rung 8: in findById(), return null when the run does not exist', () => {
    it('returns null for an id that is not in the database', async () => {
      expect(
        await repository.findById('00000000-0000-4000-8000-000000000000'),
      ).toBeNull();
    });
  });
});
