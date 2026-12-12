import type { InvoiceStatus } from '../../../invoices/domain/models/invoice.js';
import type { ReminderRange } from './reminder.js';

export interface ReminderDelivery {
  readonly reminderId: string;
  readonly range: ReminderRange;
  readonly sentAt: Date | null;
  readonly invoiceStatus: InvoiceStatus;
  readonly folio: number;
  readonly dueDate: string;
  readonly balance: string;
  readonly currency: string;
  readonly customerName: string;
  readonly customerEmail: string;
}

export interface ReminderEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}
