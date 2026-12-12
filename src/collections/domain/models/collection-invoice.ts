import type { Invoice } from '../../../invoices/domain/models/invoice.js';

export type CollectionInvoice = Pick<Invoice, 'id' | 'status' | 'dueDate'>;
