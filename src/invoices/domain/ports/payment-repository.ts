import type { NewAuditEvent } from '../../../audit/domain/models/audit-event.js';
import type {
  InvoicePaymentState,
  NewPayment,
  Payment,
  PaymentAllocation,
} from '../models/payment.js';

export type AllocatePayment = (
  invoice: InvoicePaymentState,
) => PaymentAllocation;

export type AuditPayment = (payment: Payment) => NewAuditEvent;

export abstract class PaymentRepository {
  abstract register(
    invoiceId: string,
    payment: NewPayment,
    allocate: AllocatePayment,
    audit: AuditPayment,
  ): Promise<Payment | null>;

  abstract findByInvoiceId(invoiceId: string): Promise<Payment[] | null>;
}
