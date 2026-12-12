import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { ProcessCollectionRunUseCase } from '../../application/process-collection-run.use-case.js';
import {
  COLLECTION_RUNS_QUEUE,
  type CollectionRunJobData,
} from './collections-queues.js';

@Processor(COLLECTION_RUNS_QUEUE)
export class CollectionRunProcessor extends WorkerHost {
  constructor(
    private readonly processCollectionRun: ProcessCollectionRunUseCase,
  ) {
    super();
  }

  async process(job: Job<CollectionRunJobData>): Promise<void> {
    await this.processCollectionRun.execute(job.data.collectionRunId);
  }
}
