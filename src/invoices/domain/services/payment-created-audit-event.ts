import type { NewAuditEvent } from '../../../audit/domain/models/audit-event.js';
import type { Payment } from '../models/payment.js';

export const paymentCreatedAuditEvent = (
  actorId: string,
  payment: Payment,
): NewAuditEvent => ({
  actorId,
  module: 'invoices',
  action: 'payment.created',
  resourceType: 'Payment',
  resourceId: payment.id,
  details: {
    invoiceId: payment.invoiceId,
    amount: payment.amount,
    appliedAmount: payment.appliedAmount,
    creditAmount: payment.creditAmount,
  },
});
