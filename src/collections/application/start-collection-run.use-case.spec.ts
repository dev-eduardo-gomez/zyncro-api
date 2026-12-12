import { Clock } from '../../shared/domain/ports/clock.js';
import { CollectionRunInProgress } from '../domain/errors/collection-run-in-progress.error.js';
import type {
  CollectionRun,
  CollectionRunTrigger,
} from '../domain/models/collection-run.js';
import { CollectionRunQueue } from '../domain/ports/collection-run-queue.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';
import { StartCollectionRunUseCase } from './start-collection-run.use-case.js';

const NOW = new Date('2026-11-10T06:00:00Z');

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

class FakeCollectionRunRepository extends CollectionRunRepository {
  readonly runs: CollectionRun[] = [];

  start(
    trigger: CollectionRunTrigger,
    startedAt: Date,
  ): Promise<CollectionRun> {
    if (this.runs.some((run) => run.status === 'RUNNING')) {
      return Promise.reject(new CollectionRunInProgress());
    }
    const run: CollectionRun = {
      id: `run-${this.runs.length + 1}`,
      trigger,
      status: 'RUNNING',
      startedAt,
      finishedAt: null,
      result: null,
    };
    this.runs.push(run);
    return Promise.resolve(run);
  }

  complete(): Promise<void> {
    throw new Error('not used by StartCollectionRunUseCase');
  }

  fail(id: string, finishedAt: Date): Promise<void> {
    const index = this.runs.findIndex((run) => run.id === id);
    this.runs[index] = { ...this.runs[index], status: 'FAILED', finishedAt };
    return Promise.resolve();
  }

  findById(): never {
    throw new Error('not used by StartCollectionRunUseCase');
  }
}

class RecordingCollectionRunQueue extends CollectionRunQueue {
  readonly enqueued: string[] = [];
  failure: Error | null = null;

  enqueue(collectionRunId: string): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    this.enqueued.push(collectionRunId);
    return Promise.resolve();
  }
}

const setup = () => {
  const repository = new FakeCollectionRunRepository();
  const queue = new RecordingCollectionRunQueue();
  const useCase = new StartCollectionRunUseCase(
    repository,
    queue,
    new FixedClock(),
  );
  return { repository, queue, useCase };
};

describe('StartCollectionRunUseCase', () => {
  it.each<CollectionRunTrigger>(['MANUAL', 'SCHEDULED'])(
    'opens a %s run and queues it for processing',
    async (trigger) => {
      const { repository, queue, useCase } = setup();

      const run = await useCase.execute(trigger);

      expect(run).toEqual({
        id: 'run-1',
        trigger,
        status: 'RUNNING',
        startedAt: NOW,
        finishedAt: null,
        result: null,
      });
      expect(repository.runs).toEqual([run]);
      expect(queue.enqueued).toEqual(['run-1']);
    },
  );

  it('rejects with CollectionRunInProgress while another run is RUNNING and queues nothing new', async () => {
    const { repository, queue, useCase } = setup();
    await useCase.execute('SCHEDULED');

    await expect(useCase.execute('MANUAL')).rejects.toThrow(
      CollectionRunInProgress,
    );

    expect(repository.runs).toHaveLength(1);
    expect(queue.enqueued).toEqual(['run-1']);
  });

  it('marks the run FAILED when it cannot be queued, so a later run can start', async () => {
    const { repository, queue, useCase } = setup();
    const queueDown = new Error('queue unavailable');
    queue.failure = queueDown;

    await expect(useCase.execute('MANUAL')).rejects.toBe(queueDown);

    expect(repository.runs[0]).toMatchObject({
      id: 'run-1',
      status: 'FAILED',
      finishedAt: NOW,
    });

    queue.failure = null;
    await expect(useCase.execute('MANUAL')).resolves.toMatchObject({
      id: 'run-2',
      status: 'RUNNING',
    });
  });
});
