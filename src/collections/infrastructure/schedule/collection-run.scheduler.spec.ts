import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { StartCollectionRunUseCase } from '../../application/start-collection-run.use-case.js';
import { CollectionRunInProgress } from '../../domain/errors/collection-run-in-progress.error.js';
import type {
  CollectionRun,
  CollectionRunTrigger,
} from '../../domain/models/collection-run.js';
import { CollectionRunScheduler } from './collection-run.scheduler.js';

const STARTED_RUN: CollectionRun = {
  id: 'run-1',
  trigger: 'SCHEDULED',
  status: 'RUNNING',
  startedAt: new Date('2026-12-10T07:00:00.000Z'),
  finishedAt: null,
  result: null,
};

class FakeStartCollectionRun {
  readonly calls: CollectionRunTrigger[] = [];
  failure: Error | null = null;

  execute(trigger: CollectionRunTrigger): Promise<CollectionRun> {
    this.calls.push(trigger);
    return this.failure === null
      ? Promise.resolve(STARTED_RUN)
      : Promise.reject(this.failure);
  }
}

describe('CollectionRunScheduler, solved rung by rung from top to bottom', () => {
  let useCase: FakeStartCollectionRun;
  let scheduler: CollectionRunScheduler;

  beforeEach(() => {
    useCase = new FakeStartCollectionRun();
    scheduler = new CollectionRunScheduler(
      useCase as unknown as StartCollectionRunUseCase,
    );
  });

  describe('rung 1: startNightlyRun() requests a SCHEDULED run from the same use case as the POST (R1)', () => {
    it('calls StartCollectionRunUseCase once with SCHEDULED', async () => {
      await scheduler.startNightlyRun();

      expect(useCase.calls).toEqual(['SCHEDULED']);
    });
  });

  describe('rung 2: when a run is already in progress, the nightly run is skipped without failing (R3)', () => {
    it('finishes without error when the use case throws CollectionRunInProgress', async () => {
      useCase.failure = new CollectionRunInProgress();

      await expect(scheduler.startNightlyRun()).resolves.toBeUndefined();
    });
  });

  describe('rung 3: any other error is not hidden', () => {
    it('rethrows the use case error without wrapping it', async () => {
      const failure = new Error('redis is down');
      useCase.failure = failure;

      await expect(scheduler.startNightlyRun()).rejects.toBe(failure);
    });
  });

  describe('rung 4: Nest schedules it every day at 07:00 UTC (01:00 in Mexico City), so "today" in UTC is the same day as in Mexico', () => {
    it('registers the "nightly-collection-run" cron with "0 7 * * *" in UTC', async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [ScheduleModule.forRoot()],
        providers: [
          CollectionRunScheduler,
          { provide: StartCollectionRunUseCase, useValue: useCase },
        ],
      }).compile();
      await moduleRef.init();

      try {
        const job = moduleRef
          .get(SchedulerRegistry)
          .getCronJob('nightly-collection-run');
        expect(job.cronTime.source).toBe('0 7 * * *');
        expect(job.cronTime.timeZone).toBe('UTC');
      } finally {
        await moduleRef.close();
      }
    });
  });
});
