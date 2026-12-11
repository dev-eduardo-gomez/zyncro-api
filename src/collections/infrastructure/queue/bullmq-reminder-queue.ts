import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { ReminderQueue } from '../../domain/ports/reminder-queue.js';
import {
  DELIVER_REMINDER_JOB,
  REMINDERS_QUEUE,
  type ReminderJobData,
} from './collections-queues.js';

@Injectable()
export class BullMqReminderQueue extends ReminderQueue {
  constructor(
    @InjectQueue(REMINDERS_QUEUE)
    private readonly queue: Queue<ReminderJobData>,
  ) {
    super();
  }

  async enqueue(reminderId: string): Promise<void> {
    await this.queue.add(
      DELIVER_REMINDER_JOB,
      {
        reminderId,
      },
      {
        jobId: reminderId,
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 60_000,
        },
        removeOnFail: false,
      },
    );
  }
}
