import { Clock } from '../../shared/domain/ports/clock.js';
import type { InvoiceStatus } from '../../invoices/domain/models/invoice.js';
import type {
  ReminderDelivery,
  ReminderEmail,
} from '../domain/models/reminder-delivery.js';
import { ReminderMailer } from '../domain/ports/reminder-mailer.js';
import { ReminderRepository } from '../domain/ports/reminder-repository.js';
import { buildReminderEmail } from '../domain/services/build-reminder-email.js';
import { DeliverReminderUseCase } from './deliver-reminder.use-case.js';

const NOW = new Date('2026-11-10T07:00:00Z');

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

class FakeReminderRepository extends ReminderRepository {
  readonly marked: { reminderId: string; sentAt: Date }[] = [];

  constructor(private readonly delivery: ReminderDelivery | null) {
    super();
  }

  record(): never {
    throw new Error('not used by DeliverReminderUseCase');
  }

  findForDelivery(reminderId: string): Promise<ReminderDelivery | null> {
    return Promise.resolve(
      this.delivery?.reminderId === reminderId ? this.delivery : null,
    );
  }

  markSent(reminderId: string, sentAt: Date): Promise<void> {
    this.marked.push({ reminderId, sentAt });
    return Promise.resolve();
  }
}

class RecordingReminderMailer extends ReminderMailer {
  readonly sent: ReminderEmail[] = [];
  failure: Error | null = null;

  send(email: ReminderEmail): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    this.sent.push(email);
    return Promise.resolve();
  }
}

const pendingDelivery = (
  changes: Partial<ReminderDelivery> = {},
): ReminderDelivery => ({
  reminderId: 'reminder-1',
  range: 'T_MINUS_2',
  sentAt: null,
  invoiceStatus: 'PENDING',
  folio: 1042,
  dueDate: '2026-11-12',
  balance: '1160.00',
  currency: 'MXN',
  customerName: 'Acme Logistics',
  customerEmail: 'billing@acme.example',
  ...changes,
});

const setup = (delivery: ReminderDelivery | null) => {
  const reminders = new FakeReminderRepository(delivery);
  const mailer = new RecordingReminderMailer();
  const useCase = new DeliverReminderUseCase(
    reminders,
    mailer,
    new FixedClock(),
  );
  return { reminders, mailer, useCase };
};

describe('DeliverReminderUseCase.execute(reminderId), solved rung by rung from top to bottom', () => {
  describe('rung 1: load the reminder with findForDelivery(reminderId) and send buildReminderEmail(delivery) with reminderMailer.send()', () => {
    it('sends the email built for that reminder', async () => {
      const delivery = pendingDelivery();
      const { mailer, useCase } = setup(delivery);

      await useCase.execute('reminder-1');

      expect(mailer.sent).toEqual([buildReminderEmail(delivery)]);
    });
  });

  describe('rung 2: after sending, call markSent(reminderId, clock.now()) (R6)', () => {
    it('leaves evidence of when the reminder was sent', async () => {
      const { reminders, useCase } = setup(pendingDelivery());

      await useCase.execute('reminder-1');

      expect(reminders.marked).toEqual([
        { reminderId: 'reminder-1', sentAt: NOW },
      ]);
    });
  });

  describe('rung 3: when findForDelivery returns null, return without sending or throwing', () => {
    it('finishes quietly for a reminder that no longer exists, so the queue does not retry it', async () => {
      const { reminders, mailer, useCase } = setup(null);

      await expect(useCase.execute('missing')).resolves.toBeUndefined();

      expect(mailer.sent).toEqual([]);
      expect(reminders.marked).toEqual([]);
    });
  });

  describe('rung 4: when delivery.sentAt is not null, return without sending (R2)', () => {
    it('does not send the same reminder twice when its job runs again', async () => {
      const { reminders, mailer, useCase } = setup(
        pendingDelivery({ sentAt: new Date('2026-11-10T06:00:00Z') }),
      );

      await useCase.execute('reminder-1');

      expect(mailer.sent).toEqual([]);
      expect(reminders.marked).toEqual([]);
    });
  });

  describe('rung 5: when canReceiveReminders(delivery.invoiceStatus) is false, return without sending (R4)', () => {
    it.each<InvoiceStatus>(['PAID', 'CANCELLED', 'DISPUTED'])(
      'does not send to an invoice that became %s after the reminder was queued',
      async (invoiceStatus) => {
        const { reminders, mailer, useCase } = setup(
          pendingDelivery({ invoiceStatus }),
        );

        await useCase.execute('reminder-1');

        expect(mailer.sent).toEqual([]);
        expect(reminders.marked).toEqual([]);
      },
    );
  });

  describe('rung 6: nothing new, as long as you do not catch the error that send() throws', () => {
    it('rethrows the mailer error and does not mark the reminder as sent, so the queue retries it (R5)', async () => {
      const { reminders, mailer, useCase } = setup(pendingDelivery());
      const smtpDown = new Error('smtp unavailable');
      mailer.failure = smtpDown;

      await expect(useCase.execute('reminder-1')).rejects.toBe(smtpDown);

      expect(reminders.marked).toEqual([]);
    });
  });
});
