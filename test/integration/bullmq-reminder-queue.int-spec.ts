import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { loadRedisConfig } from '../../src/shared/infrastructure/queue/redis.config.js';
import { BullMqReminderQueue } from '../../src/collections/infrastructure/queue/bullmq-reminder-queue.js';
import {
  DELIVER_REMINDER_JOB,
  type ReminderJobData,
} from '../../src/collections/infrastructure/queue/collections-queues.js';

if (existsSync('.env')) process.loadEnvFile();

describe('BullMqReminderQueue, solved rung by rung from top to bottom', () => {
  const connection = loadRedisConfig(process.env);
  let queue: Queue<ReminderJobData>;
  let adapter: BullMqReminderQueue;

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

    queue = new Queue(`reminders-int-${Date.now()}`, { connection });
    adapter = new BullMqReminderQueue(queue);
  });

  afterAll(async () => {
    if (queue === undefined) return;
    await queue.obliterate({ force: true });
    await queue.close();
  });

  describe('rung 1: enqueue() adds a "deliver-reminder" job whose jobId and data are the reminder id', () => {
    it('leaves a job with the reminder id in the queue', async () => {
      const reminderId = randomUUID();

      await adapter.enqueue(reminderId);

      const job = await queue.getJob(reminderId);
      expect(job?.name).toBe(DELIVER_REMINDER_JOB);
      expect(job?.data).toEqual({ reminderId });
    });
  });

  describe('rung 2: nothing new, confirms that jobId = id prevents duplicate emails (R2)', () => {
    it('enqueuing the same reminder twice leaves a single job', async () => {
      const reminderId = randomUUID();

      await adapter.enqueue(reminderId);
      await adapter.enqueue(reminderId);

      const waiting = await queue.getJobs(['waiting']);
      expect(
        waiting.filter((job) => job.data.reminderId === reminderId),
      ).toHaveLength(1);
    });
  });

  describe('rung 3: a failed delivery is retried up to 5 times with exponential backoff starting at 1 minute (R5)', () => {
    it('adds the job with 5 attempts and an exponential backoff of 60 000 ms', async () => {
      const reminderId = randomUUID();

      await adapter.enqueue(reminderId);

      const job = await queue.getJob(reminderId);
      expect(job?.opts.attempts).toBe(5);
      expect(job?.opts.backoff).toEqual({ type: 'exponential', delay: 60_000 });
    });
  });

  describe('rung 4: when it runs out of attempts, the failed job stays visible in the queue (R5)', () => {
    it('adds the job and keeps it when it fails', async () => {
      const reminderId = randomUUID();

      await adapter.enqueue(reminderId);

      const job = await queue.getJob(reminderId);
      expect(job?.opts.removeOnFail).toBe(false);
    });
  });
});
