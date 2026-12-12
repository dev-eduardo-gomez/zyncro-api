import { Injectable } from '@nestjs/common';
import { Clock } from '../../shared/domain/ports/clock.js';
import { CollectionInvoiceRepository } from '../domain/ports/collection-invoice-repository.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';
import { ReminderQueue } from '../domain/ports/reminder-queue.js';
import { ReminderRepository } from '../domain/ports/reminder-repository.js';
import { reminderRangeFor } from '../domain/services/reminder-range-for.js';
import { computeDueDate } from '../../invoices/domain/services/compute-due-date.js';
import { canReceiveReminders } from '../domain/services/can-receive-reminders.js';
import { shouldMarkOverdue } from '../domain/services/should-mark-overdue.js';

@Injectable()
export class ProcessCollectionRunUseCase {
  constructor(
    private readonly collectionRunRepository: CollectionRunRepository,
    private readonly collectionInvoiceRepository: CollectionInvoiceRepository,
    private readonly reminderRepository: ReminderRepository,
    private readonly reminderQueue: ReminderQueue,
    private readonly clock: Clock,
  ) {}

  async execute(collectionRunId: string): Promise<void> {
    const today = computeDueDate(this.clock.now(), 0);
    let markedOverdue = 0;
    let remindersQueued = 0;

    try {
      const invoiceCollection =
        await this.collectionInvoiceRepository.findOpen();

      for (const invoice of invoiceCollection) {
        if (!canReceiveReminders(invoice.status)) continue;

        if (shouldMarkOverdue(invoice, today)) {
          const wasMarked = await this.collectionInvoiceRepository.markOverdue(
            invoice.id,
          );
          if (!wasMarked) continue;
          markedOverdue += 1;
        }

        const reminderRange = reminderRangeFor(invoice.dueDate, today);

        if (reminderRange === null) continue;
        const reminderCreate = await this.reminderRepository.record({
          invoiceId: invoice.id,
          collectionRunId: collectionRunId,
          range: reminderRange,
          channel: 'EMAIL',
        });

        if (reminderCreate !== null) {
          await this.reminderQueue.enqueue(reminderCreate.id);
          remindersQueued += 1;
        }
      }

      await this.collectionRunRepository.complete(
        collectionRunId,
        {
          invoicesChecked: invoiceCollection.length,
          markedOverdue,
          remindersQueued,
        },
        this.clock.now(),
      );
    } catch (error) {
      await this.collectionRunRepository.fail(
        collectionRunId,
        this.clock.now(),
      );
      throw error;
    }
  }
}
