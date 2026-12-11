import type { Job } from 'bullmq';
import type { ProcessCollectionRunUseCase } from '../../application/process-collection-run.use-case.js';
import { CollectionRunProcessor } from './collection-run.processor.js';
import type { CollectionRunJobData } from './collections-queues.js';

class FakeProcessCollectionRun {
  readonly calls: string[] = [];
  failure: Error | null = null;

  execute(collectionRunId: string): Promise<void> {
    this.calls.push(collectionRunId);
    return this.failure === null
      ? Promise.resolve()
      : Promise.reject(this.failure);
  }
}

const jobFor = (collectionRunId: string) =>
  ({ data: { collectionRunId } }) as Job<CollectionRunJobData>;

describe('CollectionRunProcessor, solved rung by rung from top to bottom', () => {
  let useCase: FakeProcessCollectionRun;
  let processor: CollectionRunProcessor;

  beforeEach(() => {
    useCase = new FakeProcessCollectionRun();
    processor = new CollectionRunProcessor(
      useCase as unknown as ProcessCollectionRunUseCase,
    );
  });

  describe('rung 1: process(job) calls ProcessCollectionRunUseCase once with the collectionRunId of the job', () => {
    it('processes the run carried by the job', async () => {
      await processor.process(jobFor('run-1'));

      expect(useCase.calls).toEqual(['run-1']);
    });
  });

  describe('rung 2: when the use case fails, process(job) fails with the same error so BullMQ marks the job as failed (R5)', () => {
    it('rethrows the use case error without wrapping it', async () => {
      const failure = new Error('database is down');
      useCase.failure = failure;

      await expect(processor.process(jobFor('run-2'))).rejects.toBe(failure);
    });
  });
});
