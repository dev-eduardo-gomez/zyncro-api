import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaCollectionInvoiceRepository } from '../../src/collections/infrastructure/persistence/prisma-collection-invoice-repository.js';
import type { InvoiceStatus } from '../../src/invoices/domain/models/invoice.js';

if (existsSync('.env')) process.loadEnvFile();

describe('PrismaCollectionInvoiceRepository, solved rung by rung from top to bottom', () => {
  let prisma: PrismaService;
  let repository: PrismaCollectionInvoiceRepository;
  const taxIdPrefix = `COL-INV-INT-${Date.now()}`;
  let sequence = 0;

  const createInvoice = async (
    status: InvoiceStatus = 'PENDING',
    dueDate = '2026-11-12',
  ) => {
    sequence += 1;
    const customer = await prisma.customer.create({
      data: {
        taxId: `${taxIdPrefix}-${sequence}`,
        legalName: 'Collection Invoice Int Corp',
        address: 'Av. Siempre Viva 123, CDMX',
        contactEmail: `billing-${sequence}@collection-invoice.int`,
        creditDays: 30,
      },
    });
    const invoice = await prisma.invoice.create({
      data: {
        customerId: customer.id,
        currency: 'MXN',
        subtotal: '1000.00',
        tax: '160.00',
        total: '1160.00',
        balance: '1160.00',
        status,
        dueDate: new Date(dueDate),
      },
    });
    return invoice.id;
  };

  const statusOf = async (invoiceId: string) =>
    (await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } }))
      .status;

  const onlyOwn = async (ids: string[]) =>
    (await repository.findOpen()).filter((invoice) => ids.includes(invoice.id));

  beforeAll(() => {
    prisma = new PrismaService();
    repository = new PrismaCollectionInvoiceRepository(prisma);
  });

  afterAll(async () => {
    const owned = { customer: { taxId: { startsWith: taxIdPrefix } } };
    await prisma.invoice.deleteMany({ where: owned });
    await prisma.customer.deleteMany({
      where: { taxId: { startsWith: taxIdPrefix } },
    });
    await prisma.$disconnect();
  });

  describe('rung 1: findOpen() reads the invoices with select { id, status, dueDate } and turns dueDate into YYYY-MM-DD', () => {
    it('returns only the fields the run needs, with the due date as a calendar day', async () => {
      const id = await createInvoice('PENDING', '2026-11-12');

      expect(await onlyOwn([id])).toEqual([
        { id, status: 'PENDING', dueDate: '2026-11-12' },
      ]);
    });
  });

  describe('rung 2: in findOpen(), filter with status notIn PAID and CANCELLED', () => {
    it.each<InvoiceStatus>(['PENDING', 'OVERDUE', 'DISPUTED'])(
      'includes a %s invoice',
      async (status) => {
        const id = await createInvoice(status);

        expect(await onlyOwn([id])).toEqual([
          expect.objectContaining({ id, status }),
        ]);
      },
    );

    it.each<InvoiceStatus>(['PAID', 'CANCELLED'])(
      'leaves out a %s invoice, because there is nothing left to collect',
      async (status) => {
        const id = await createInvoice(status);

        expect(await onlyOwn([id])).toEqual([]);
      },
    );
  });

  describe('rung 3: markOverdue(invoiceId) runs invoice.updateMany with where id and status PENDING, data status OVERDUE, and returns count === 1', () => {
    it('marks a PENDING invoice as OVERDUE and returns true (S2)', async () => {
      const id = await createInvoice('PENDING');

      expect(await repository.markOverdue(id)).toBe(true);
      expect(await statusOf(id)).toBe('OVERDUE');
    });
  });

  describe('rung 4: nothing new, the status PENDING condition protects invoices that changed after findOpen()', () => {
    it.each<InvoiceStatus>(['PAID', 'CANCELLED', 'DISPUTED', 'OVERDUE'])(
      'returns false and leaves a %s invoice unchanged',
      async (status) => {
        const id = await createInvoice(status);

        expect(await repository.markOverdue(id)).toBe(false);
        expect(await statusOf(id)).toBe(status);
      },
    );

    it('returns false for an invoice that does not exist', async () => {
      expect(await repository.markOverdue(randomUUID())).toBe(false);
    });
  });
});
