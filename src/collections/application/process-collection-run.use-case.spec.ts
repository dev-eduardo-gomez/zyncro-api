import { Clock } from '../../shared/domain/ports/clock.js';
import type { InvoiceStatus } from '../../invoices/domain/models/invoice.js';
import type { CollectionInvoice } from '../domain/models/collection-invoice.js';
import type { CollectionRunResult } from '../domain/models/collection-run.js';
import type { NewReminder, Reminder } from '../domain/models/reminder.js';
import { CollectionInvoiceRepository } from '../domain/ports/collection-invoice-repository.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';
import { ReminderQueue } from '../domain/ports/reminder-queue.js';
import { ReminderRepository } from '../domain/ports/reminder-repository.js';
import { ProcessCollectionRunUseCase } from './process-collection-run.use-case.js';

const NOW = new Date('2026-11-10T06:00:00Z');

const DUE_IN_10_DAYS = '2026-11-20';
const DUE_IN_5_DAYS = '2026-11-15';
const DUE_IN_4_DAYS = '2026-11-14';
const DUE_IN_2_DAYS = '2026-11-12';
const DUE_TODAY = '2026-11-10';
const DUE_YESTERDAY = '2026-11-09';
const DUE_2_DAYS_AGO = '2026-11-08';
const DUE_3_DAYS_AGO = '2026-11-07';
const DUE_7_DAYS_AGO = '2026-11-03';

const invoice = (
  id: string,
  status: InvoiceStatus,
  dueDate: string,
): CollectionInvoice => ({ id, status, dueDate });

class SettableClock extends Clock {
  constructor(private current: Date = NOW) {
    super();
  }

  now(): Date {
    return new Date(this.current);
  }
}

class FakeCollectionRunRepository extends CollectionRunRepository {
  readonly completed: {
    id: string;
    result: CollectionRunResult;
    finishedAt: Date;
  }[] = [];
  readonly failed: { id: string; finishedAt: Date }[] = [];

  start(): never {
    throw new Error('not used by ProcessCollectionRunUseCase');
  }

  complete(
    id: string,
    result: CollectionRunResult,
    finishedAt: Date,
  ): Promise<void> {
    this.completed.push({ id, result, finishedAt });
    return Promise.resolve();
  }

  fail(id: string, finishedAt: Date): Promise<void> {
    this.failed.push({ id, finishedAt });
    return Promise.resolve();
  }

  findById(): never {
    throw new Error('not used by ProcessCollectionRunUseCase');
  }
}

class FakeCollectionInvoiceRepository extends CollectionInvoiceRepository {
  readonly invoices: CollectionInvoice[];
  readonly paidMeanwhile = new Set<string>();

  constructor(invoices: CollectionInvoice[]) {
    super();
    this.invoices = invoices.map((entry) => ({ ...entry }));
  }

  findOpen(): Promise<CollectionInvoice[]> {
    return Promise.resolve(this.invoices.map((entry) => ({ ...entry })));
  }

  markOverdue(invoiceId: string): Promise<boolean> {
    const found = this.invoices.find(({ id }) => id === invoiceId);
    if (
      !found ||
      found.status !== 'PENDING' ||
      this.paidMeanwhile.has(invoiceId)
    ) {
      return Promise.resolve(false);
    }
    const index = this.invoices.indexOf(found);
    this.invoices[index] = { ...found, status: 'OVERDUE' };
    return Promise.resolve(true);
  }

  statusOf(invoiceId: string) {
    return this.invoices.find(({ id }) => id === invoiceId)?.status;
  }
}

class FakeReminderRepository extends ReminderRepository {
  readonly reminders: Reminder[] = [];

  record(reminder: NewReminder): Promise<Reminder | null> {
    const alreadyRecorded = this.reminders.some(
      ({ invoiceId, range }) =>
        invoiceId === reminder.invoiceId && range === reminder.range,
    );
    if (alreadyRecorded) return Promise.resolve(null);
    const recorded: Reminder = {
      ...reminder,
      id: `reminder-${this.reminders.length + 1}`,
      queuedAt: NOW,
      sentAt: null,
    };
    this.reminders.push(recorded);
    return Promise.resolve(recorded);
  }

  findForDelivery(): never {
    throw new Error('not used by ProcessCollectionRunUseCase');
  }

  markSent(): never {
    throw new Error('not used by ProcessCollectionRunUseCase');
  }

  rangesByInvoice() {
    return this.reminders.map(({ invoiceId, range }) => ({ invoiceId, range }));
  }
}

class RecordingReminderQueue extends ReminderQueue {
  readonly enqueued: string[] = [];
  failure: Error | null = null;

  enqueue(reminderId: string): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    this.enqueued.push(reminderId);
    return Promise.resolve();
  }
}

const setup = (invoices: CollectionInvoice[], clock = new SettableClock()) => {
  const runs = new FakeCollectionRunRepository();
  const invoiceRepository = new FakeCollectionInvoiceRepository(invoices);
  const reminders = new FakeReminderRepository();
  const queue = new RecordingReminderQueue();
  const useCase = new ProcessCollectionRunUseCase(
    runs,
    invoiceRepository,
    reminders,
    queue,
    clock,
  );
  return { runs, invoiceRepository, reminders, queue, useCase };
};

describe('ProcessCollectionRunUseCase.execute(collectionRunId), solved rung by rung from top to bottom', () => {
  describe('rung 1: make execute async and stop throwing', () => {
    it('records and queues nothing for an invoice due in 4 days, which is no reminder day', async () => {
      const { reminders, queue, useCase } = setup([
        invoice('due-in-4-days', 'PENDING', DUE_IN_4_DAYS),
      ]);

      await useCase.execute('run-1');

      expect(reminders.reminders).toEqual([]);
      expect(queue.enqueued).toEqual([]);
    });
  });

  describe('rung 2: today = computeDueDate(clock.now(), 0), loop over findOpen(), get the range with reminderRangeFor (null means continue), record() it and enqueue() its id', () => {
    it('records invoiceId, collectionRunId, range and channel EMAIL, then queues the id record() returned', async () => {
      const { reminders, queue, useCase } = setup([
        invoice('inv-1', 'PENDING', DUE_IN_2_DAYS),
      ]);

      await useCase.execute('run-1');

      expect(reminders.reminders).toEqual([
        expect.objectContaining({
          invoiceId: 'inv-1',
          collectionRunId: 'run-1',
          range: 'T_MINUS_2',
          channel: 'EMAIL',
        }),
      ]);
      expect(queue.enqueued).toEqual(['reminder-1']);
    });
  });

  describe('rung 3: nothing new, the rung 2 loop already finds every range', () => {
    it('finds one range per reminder day: T-5, T-2, T-0, T+3 and T+7', async () => {
      const { reminders, useCase } = setup([
        invoice('due-in-5-days', 'PENDING', DUE_IN_5_DAYS),
        invoice('due-in-2-days', 'PENDING', DUE_IN_2_DAYS),
        invoice('due-today', 'PENDING', DUE_TODAY),
        invoice('due-3-days-ago', 'OVERDUE', DUE_3_DAYS_AGO),
        invoice('due-7-days-ago', 'OVERDUE', DUE_7_DAYS_AGO),
      ]);

      await useCase.execute('run-1');

      expect(reminders.rangesByInvoice()).toEqual([
        { invoiceId: 'due-in-5-days', range: 'T_MINUS_5' },
        { invoiceId: 'due-in-2-days', range: 'T_MINUS_2' },
        { invoiceId: 'due-today', range: 'T_0' },
        { invoiceId: 'due-3-days-ago', range: 'T_PLUS_3' },
        { invoiceId: 'due-7-days-ago', range: 'T_PLUS_7' },
      ]);
    });
  });

  describe('rung 4: nothing new, today from computeDueDate is already the UTC calendar day', () => {
    it('treats 23:30 on Nov 10 in Mexico City as Nov 11, so an invoice due Nov 13 is at T_MINUS_2', async () => {
      const lateEveningInMexicoCity = new Date('2026-11-10T23:30:00-06:00');
      const { reminders, useCase } = setup(
        [invoice('inv-1', 'PENDING', '2026-11-13')],
        new SettableClock(lateEveningInMexicoCity),
      );

      await useCase.execute('run-1');

      expect(reminders.rangesByInvoice()).toEqual([
        { invoiceId: 'inv-1', range: 'T_MINUS_2' },
      ]);
    });
  });

  describe('rung 5: after the loop, call complete(collectionRunId, { invoicesChecked: invoices.length, markedOverdue: 0, remindersQueued: 0 }, clock.now())', () => {
    it('counts every invoice findOpen() returns as checked, including the ones it skips', async () => {
      const { runs, useCase } = setup([
        invoice('reminded', 'PENDING', DUE_IN_2_DAYS),
        invoice('no-reminder-day', 'PENDING', DUE_IN_10_DAYS),
        invoice('disputed', 'DISPUTED', DUE_TODAY),
      ]);

      await useCase.execute('run-1');

      expect(runs.completed[0].result.invoicesChecked).toBe(3);
    });
  });

  describe('rung 6: first thing in the loop, continue when canReceiveReminders(status) is false (R4)', () => {
    it.each(['PAID', 'CANCELLED', 'DISPUTED'] as const)(
      'neither reminds nor marks OVERDUE a %s invoice',
      async (status) => {
        const { invoiceRepository, reminders, queue, useCase } = setup([
          invoice('due-today', status, DUE_TODAY),
          invoice('past-due', status, DUE_3_DAYS_AGO),
        ]);

        await useCase.execute('run-1');

        expect(reminders.reminders).toEqual([]);
        expect(queue.enqueued).toEqual([]);
        expect(invoiceRepository.statusOf('past-due')).toBe(status);
      },
    );
  });

  describe('rung 7: continue when record() returns null, and count remindersQueued after each enqueue() (R2)', () => {
    it('queues nothing when record() returns null, because that invoice already got that range in an earlier run', async () => {
      const { reminders, queue, runs, useCase } = setup([
        invoice('inv-1', 'PENDING', DUE_IN_2_DAYS),
      ]);

      await useCase.execute('run-1');
      await useCase.execute('run-2');

      expect(reminders.reminders).toHaveLength(1);
      expect(reminders.reminders[0].collectionRunId).toBe('run-1');
      expect(queue.enqueued).toEqual(['reminder-1']);
      expect(runs.completed[1].result.remindersQueued).toBe(0);
    });
  });

  describe('rung 8: before getting the range, call markOverdue(id) when shouldMarkOverdue(invoice, today) is true (S2)', () => {
    it('marks a PENDING invoice due yesterday as OVERDUE', async () => {
      const { invoiceRepository, useCase } = setup([
        invoice('due-yesterday', 'PENDING', DUE_YESTERDAY),
      ]);

      await useCase.execute('run-1');

      expect(invoiceRepository.statusOf('due-yesterday')).toBe('OVERDUE');
    });
  });

  describe('rung 9: nothing new, an invoice due today is not overdue yet', () => {
    it('leaves a PENDING invoice due today as PENDING', async () => {
      const { invoiceRepository, useCase } = setup([
        invoice('due-today', 'PENDING', DUE_TODAY),
      ]);

      await useCase.execute('run-1');

      expect(invoiceRepository.statusOf('due-today')).toBe('PENDING');
    });
  });

  describe('rung 10: nothing new, as long as marking an invoice OVERDUE does not skip the rest of the loop for it', () => {
    it('marks a PENDING invoice due 3 days ago as OVERDUE and still sends it T_PLUS_3', async () => {
      const { invoiceRepository, reminders, useCase } = setup([
        invoice('inv-1', 'PENDING', DUE_3_DAYS_AGO),
      ]);

      await useCase.execute('run-1');

      expect(invoiceRepository.statusOf('inv-1')).toBe('OVERDUE');
      expect(reminders.rangesByInvoice()).toEqual([
        { invoiceId: 'inv-1', range: 'T_PLUS_3' },
      ]);
    });
  });

  describe('rung 11: continue when markOverdue(id) returns false, and count markedOverdue when it returns true', () => {
    it('skips an invoice that was paid meanwhile and does not count it as marked', async () => {
      const { invoiceRepository, reminders, queue, runs, useCase } = setup([
        invoice('inv-1', 'PENDING', DUE_3_DAYS_AGO),
      ]);
      invoiceRepository.paidMeanwhile.add('inv-1');

      await useCase.execute('run-1');

      expect(reminders.reminders).toEqual([]);
      expect(queue.enqueued).toEqual([]);
      expect(runs.completed[0].result.markedOverdue).toBe(0);
    });
  });

  describe('rung 12: pass the real markedOverdue and remindersQueued counters to complete()', () => {
    it('completes the run with invoicesChecked, markedOverdue, remindersQueued and clock.now() as finishedAt', async () => {
      const { runs, useCase } = setup([
        invoice('reminded', 'PENDING', DUE_IN_2_DAYS),
        invoice('marked-and-reminded', 'PENDING', DUE_3_DAYS_AGO),
        invoice('marked-only', 'PENDING', DUE_2_DAYS_AGO),
        invoice('untouched', 'PENDING', DUE_IN_10_DAYS),
        invoice('disputed', 'DISPUTED', DUE_TODAY),
      ]);

      await useCase.execute('run-1');

      expect(runs.completed).toEqual([
        {
          id: 'run-1',
          result: { invoicesChecked: 5, markedOverdue: 2, remindersQueued: 2 },
          finishedAt: NOW,
        },
      ]);
      expect(runs.failed).toEqual([]);
    });
  });

  describe('rung 13: wrap everything in try/catch; in the catch, call fail(collectionRunId, clock.now()) and rethrow the error', () => {
    it('marks the run FAILED and rethrows the same error when a step throws, so the run lock is released', async () => {
      const { runs, queue, useCase } = setup([
        invoice('inv-1', 'PENDING', DUE_IN_2_DAYS),
      ]);
      const queueDown = new Error('queue unavailable');
      queue.failure = queueDown;

      await expect(useCase.execute('run-1')).rejects.toBe(queueDown);

      expect(runs.failed).toEqual([{ id: 'run-1', finishedAt: NOW }]);
      expect(runs.completed).toEqual([]);
    });
  });
});
