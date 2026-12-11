import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { CollectionRunQueue } from '../../domain/ports/collection-run-queue.js';
import {
  COLLECTION_RUNS_QUEUE,
  PROCESS_COLLECTION_RUN_JOB,
  type CollectionRunJobData,
} from './collections-queues.js';

@Injectable()
export class BullMqCollectionRunQueue extends CollectionRunQueue {
  constructor(
    @InjectQueue(COLLECTION_RUNS_QUEUE)
    private readonly queue: Queue<CollectionRunJobData>,
  ) {
    super();
  }

  async enqueue(collectionRunId: string): Promise<void> {
    await this.queue.add(
      PROCESS_COLLECTION_RUN_JOB,
      {
        collectionRunId,
      },
      {
        jobId: collectionRunId,
        attempts: 1,
        removeOnFail: false,
      },
    );
  }
}
