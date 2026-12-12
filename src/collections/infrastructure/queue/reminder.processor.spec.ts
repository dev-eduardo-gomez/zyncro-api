import type { Job } from 'bullmq';
import type { DeliverReminderUseCase } from '../../application/deliver-reminder.use-case.js';
import type { ReminderJobData } from './collections-queues.js';
import { ReminderProcessor } from './reminder.processor.js';

class FakeDeliverReminder {
  readonly calls: string[] = [];
  failure: Error | null = null;

  execute(reminderId: string): Promise<void> {
    this.calls.push(reminderId);
    return this.failure === null
      ? Promise.resolve()
      : Promise.reject(this.failure);
  }
}

const jobFor = (reminderId: string) =>
  ({ data: { reminderId } }) as Job<ReminderJobData>;

describe('ReminderProcessor, solved rung by rung from top to bottom', () => {
  let useCase: FakeDeliverReminder;
  let processor: ReminderProcessor;

  beforeEach(() => {
    useCase = new FakeDeliverReminder();
    processor = new ReminderProcessor(
      useCase as unknown as DeliverReminderUseCase,
    );
  });

  describe('rung 1: process(job) calls DeliverReminderUseCase once with the reminderId of the job', () => {
    it('delivers the reminder carried by the job', async () => {
      await processor.process(jobFor('reminder-1'));

      expect(useCase.calls).toEqual(['reminder-1']);
    });
  });

  describe('rung 2: when sending fails, process(job) fails with the same error so BullMQ retries it with backoff (R5)', () => {
    it('rethrows the use case error without wrapping it', async () => {
      const failure = new Error('SMTP connection refused');
      useCase.failure = failure;

      await expect(processor.process(jobFor('reminder-2'))).rejects.toBe(
        failure,
      );
    });
  });
});
