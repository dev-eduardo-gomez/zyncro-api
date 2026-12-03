import type { CollectionInvoice } from '../models/collection-invoice.js';

export abstract class CollectionInvoiceRepository {
  abstract findOpen(): Promise<CollectionInvoice[]>;
  abstract markOverdue(invoiceId: string): Promise<boolean>;
}
