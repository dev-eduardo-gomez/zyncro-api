import type { InvoiceStatus } from '../../../invoices/domain/models/invoice.js';

const NO_REMINDER_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  'PAID',
  'CANCELLED',
  'DISPUTED',
]);

export const canReceiveReminders = (status: InvoiceStatus): boolean =>
  !NO_REMINDER_STATUSES.has(status);
