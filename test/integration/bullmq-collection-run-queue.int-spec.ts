import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { loadRedisConfig } from '../../src/shared/infrastructure/queue/redis.config.js';
import { BullMqCollectionRunQueue } from '../../src/collections/infrastructure/queue/bullmq-collection-run-queue.js';
import {
  PROCESS_COLLECTION_RUN_JOB,
  type CollectionRunJobData,
} from '../../src/collections/infrastructure/queue/collections-queues.js';

if (existsSync('.env')) process.loadEnvFile();

describe('BullMqCollectionRunQueue, solved rung by rung from top to bottom', () => {
  const connection = loadRedisConfig(process.env);
  let queue: Queue<CollectionRunJobData>;
  let adapter: BullMqCollectionRunQueue;

  beforeAll(async () => {
    const probe = new Redis({
      ...connection,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    try {
      await probe.connect();
    } catch {
      throw new Error(
        `Redis is not reachable at ${connection.host}:${connection.port}; run "docker compose up -d redis"`,
      );
    } finally {
      probe.disconnect();
    }

    queue = new Queue(`collection-runs-int-${Date.now()}`, { connection });
    adapter = new BullMqCollectionRunQueue(queue);
  });

  afterAll(async () => {
    if (queue === undefined) return;
    await queue.obliterate({ force: true });
    await queue.close();
  });

  describe('rung 1: enqueue() adds a "process-collection-run" job whose jobId and data are the run id', () => {
    it('leaves a job with the run id in the queue', async () => {
      const collectionRunId = randomUUID();

      await adapter.enqueue(collectionRunId);

      const job = await queue.getJob(collectionRunId);
      expect(job?.name).toBe(PROCESS_COLLECTION_RUN_JOB);
      expect(job?.data).toEqual({ collectionRunId });
    });
  });

  describe('rung 2: nothing new, confirms that jobId = id prevents duplicates', () => {
    it('enqueuing the same run twice leaves a single job', async () => {
      const collectionRunId = randomUUID();

      await adapter.enqueue(collectionRunId);
      await adapter.enqueue(collectionRunId);

      const waiting = await queue.getJobs(['waiting']);
      expect(
        waiting.filter((job) => job.data.collectionRunId === collectionRunId),
      ).toHaveLength(1);
    });
  });

  describe('rung 3: the run is not retried (it is already FAILED and a new one is requested), but the failed job stays visible (R5)', () => {
    it('adds the job with a single attempt and keeps it when it fails', async () => {
      const collectionRunId = randomUUID();

      await adapter.enqueue(collectionRunId);

      const job = await queue.getJob(collectionRunId);
      expect(job?.opts.attempts).toBe(1);
      expect(job?.opts.removeOnFail).toBe(false);
    });
  });
});
