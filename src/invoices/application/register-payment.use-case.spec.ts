import { NotFoundException } from '@nestjs/common';
import { RegisterPaymentUseCase } from './register-payment.use-case.js';
import {
  type AllocatePayment,
  type AuditPayment,
  PaymentRepository,
} from '../domain/ports/payment-repository.js';
import type {
  InvoicePaymentState,
  NewPayment,
  Payment,
} from '../domain/models/payment.js';
import { InvoiceCancelled } from '../domain/errors/invoice-cancelled.error.js';
import type { NewAuditEvent } from '../../audit/domain/models/audit-event.js';

const ACTOR_ID = '9c5b94b1-35ad-49bb-b118-8e8fc24abf80';

class FakePaymentRepository extends PaymentRepository {
  readonly auditEvents: NewAuditEvent[] = [];

  constructor(private readonly invoices: Map<string, InvoicePaymentState>) {
    super();
  }

  register(
    invoiceId: string,
    payment: NewPayment,
    allocate: AllocatePayment,
    audit: AuditPayment,
  ): Promise<Payment | null> {
    const invoice = this.invoices.get(invoiceId);
    if (invoice === undefined) return Promise.resolve(null);

    const allocation = allocate(invoice);
    const created: Payment = {
      id: 'payment-1',
      invoiceId,
      ...payment,
      appliedAmount: allocation.appliedAmount,
      creditAmount: allocation.creditAmount,
      createdAt: new Date('2026-11-07T12:00:00Z'),
    };
    this.auditEvents.push(audit(created));
    return Promise.resolve(created);
  }

  findByInvoiceId(): Promise<Payment[] | null> {
    throw new Error('not used by RegisterPaymentUseCase');
  }
}

const repositoryWith = (state: InvoicePaymentState) =>
  new FakePaymentRepository(new Map([['invoice-1', state]]));

describe('RegisterPaymentUseCase', () => {
  it('stores the payment split decided by the domain', async () => {
    const useCase = new RegisterPaymentUseCase(
      repositoryWith({
        status: 'PENDING',
        total: '1160.00',
        balance: '760.00',
      }),
    );

    const payment = await useCase.execute(
      'invoice-1',
      { amount: '1000.00', proofUrl: 'https://proofs.test/transfer-1.pdf' },
      ACTOR_ID,
    );

    expect(payment).toEqual({
      id: 'payment-1',
      invoiceId: 'invoice-1',
      amount: '1000.00',
      appliedAmount: '760.00',
      creditAmount: '240.00',
      proofUrl: 'https://proofs.test/transfer-1.pdf',
      createdAt: new Date('2026-11-07T12:00:00Z'),
    });
  });

  it('propagates InvoiceCancelled for a cancelled invoice', async () => {
    const useCase = new RegisterPaymentUseCase(
      repositoryWith({
        status: 'CANCELLED',
        total: '1160.00',
        balance: '1160.00',
      }),
    );

    await expect(
      useCase.execute(
        'invoice-1',
        { amount: '100.00', proofUrl: null },
        ACTOR_ID,
      ),
    ).rejects.toThrow(InvoiceCancelled);
  });

  it('throws NotFoundException when no invoice has that id', async () => {
    const useCase = new RegisterPaymentUseCase(
      new FakePaymentRepository(new Map()),
    );

    await expect(
      useCase.execute(
        'missing-id',
        { amount: '100.00', proofUrl: null },
        ACTOR_ID,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('hands the repository the payment.created event of the acting user (S1, S4)', async () => {
    const repository = repositoryWith({
      status: 'PENDING',
      total: '1160.00',
      balance: '760.00',
    });
    const useCase = new RegisterPaymentUseCase(repository);

    await useCase.execute(
      'invoice-1',
      { amount: '1000.00', proofUrl: null },
      ACTOR_ID,
    );

    expect(repository.auditEvents).toEqual([
      {
        actorId: ACTOR_ID,
        module: 'invoices',
        action: 'payment.created',
        resourceType: 'Payment',
        resourceId: 'payment-1',
        details: {
          invoiceId: 'invoice-1',
          amount: '1000.00',
          appliedAmount: '760.00',
          creditAmount: '240.00',
        },
      },
    ]);
  });
});
