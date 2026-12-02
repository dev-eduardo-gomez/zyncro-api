import type { Invoice } from '../../../invoices/domain/models/invoice.js';

export const shouldMarkOverdue = (
  invoice: Pick<Invoice, 'status' | 'dueDate'>,
  today: string,
): boolean => invoice.status === 'PENDING' && invoice.dueDate < today;
