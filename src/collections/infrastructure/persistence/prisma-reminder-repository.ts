import { Injectable } from '@nestjs/common';
import type { NewReminder, Reminder } from '../../domain/models/reminder.js';
import type { ReminderDelivery } from '../../domain/models/reminder-delivery.js';
import { ReminderRepository } from '../../domain/ports/reminder-repository.js';
import {
  Prisma,
  type Reminder as ReminderRow,
} from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/infrastructure/persistence/prisma/prisma.service.js';

const toDomain = (row: ReminderRow): Reminder => {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    collectionRunId: row.collectionRunId,
    range: row.range,
    channel: row.channel,
    queuedAt: row.queuedAt,
    sentAt: row.sentAt,
  };
};

@Injectable()
export class PrismaReminderRepository extends ReminderRepository {
  constructor(private readonly prismaService: PrismaService) {
    super();
  }

  async record(reminder: NewReminder): Promise<Reminder | null> {
    try {
      const created = await this.prismaService.reminder.create({
        data: {
          invoiceId: reminder.invoiceId,
          collectionRunId: reminder.collectionRunId,
          range: reminder.range,
          channel: reminder.channel,
        },
      });

      return toDomain(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') return null;
      }
      throw error;
    }
  }

  async findForDelivery(reminderId: string): Promise<ReminderDelivery | null> {
    const reminder = await this.prismaService.reminder.findUnique({
      where: { id: reminderId },
      include: { invoice: { include: { customer: true } } },
    });

    if (reminder === null) return null;

    return {
      reminderId: reminder.id,
      range: reminder.range,
      sentAt: reminder.sentAt,
      invoiceStatus: reminder.invoice.status,
      folio: reminder.invoice.folio,
      dueDate: reminder.invoice.dueDate.toISOString().slice(0, 10),
      balance: reminder.invoice.balance.toFixed(2),
      currency: reminder.invoice.currency,
      customerName: reminder.invoice.customer.legalName,
      customerEmail: reminder.invoice.customer.contactEmail,
    };
  }

  async markSent(reminderId: string, sentAt: Date): Promise<void> {
    await this.prismaService.reminder.update({
      where: { id: reminderId },
      data: {
        sentAt,
      },
    });
  }
}
