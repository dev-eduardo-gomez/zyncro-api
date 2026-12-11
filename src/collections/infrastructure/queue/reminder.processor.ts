import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { DeliverReminderUseCase } from '../../application/deliver-reminder.use-case.js';
import { REMINDERS_QUEUE, type ReminderJobData } from './collections-queues.js';

@Processor(REMINDERS_QUEUE)
export class ReminderProcessor extends WorkerHost {
  constructor(private readonly deliverReminder: DeliverReminderUseCase) {
    super();
  }

  async process(job: Job<ReminderJobData>): Promise<void> {
    await this.deliverReminder.execute(job.data.reminderId);
  }
}
