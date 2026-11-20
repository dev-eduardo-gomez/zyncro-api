import { paymentCreatedAuditEvent } from './payment-created-audit-event.js';
import type { Payment } from '../models/payment.js';

const payment: Payment = {
  id: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
  invoiceId: '8f14e45f-ceea-467f-a0e6-1b3c4d5e6f70',
  amount: '1400.00',
  appliedAmount: '1160.00',
  creditAmount: '240.00',
  proofUrl: 'https://proofs.test/transfer-1.pdf',
  createdAt: new Date('2026-11-18T12:00:00Z'),
};

describe('paymentCreatedAuditEvent', () => {
  it('describes who registered the payment and how it was split', () => {
    expect(
      paymentCreatedAuditEvent('9c5b94b1-35ad-49bb-b118-8e8fc24abf80', payment),
    ).toEqual({
      actorId: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80',
      module: 'invoices',
      action: 'payment.created',
      resourceType: 'Payment',
      resourceId: '7d444840-9dc0-11d1-b245-5ffdce74fad2',
      details: {
        invoiceId: '8f14e45f-ceea-467f-a0e6-1b3c4d5e6f70',
        amount: '1400.00',
        appliedAmount: '1160.00',
        creditAmount: '240.00',
      },
    });
  });
});
