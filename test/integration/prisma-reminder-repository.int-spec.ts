import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/shared/infrastructure/persistence/prisma/prisma.service.js';
import { PrismaReminderRepository } from '../../src/collections/infrastructure/persistence/prisma-reminder-repository.js';
import type { NewReminder } from '../../src/collections/domain/models/reminder.js';

if (existsSync('.env')) process.loadEnvFile();

const RUN_STARTED_AT = new Date('2001-02-01T02:00:00.000Z');
const SENT_AT = new Date('2026-11-10T07:00:00.000Z');

describe('PrismaReminderRepository, solved rung by rung from top to bottom', () => {
  let prisma: PrismaService;
  let repository: PrismaReminderRepository;
  const taxIdPrefix = `REM-INT-${Date.now()}`;
  let sequence = 0;
  let firstRunId: string;
  let secondRunId: string;

  const createFinishedRun = async () =>
    (
      await prisma.collectionRun.create({
        data: {
          trigger: 'SCHEDULED',
          status: 'COMPLETED',
          runningLock: null,
          startedAt: RUN_STARTED_AT,
          finishedAt: RUN_STARTED_AT,
        },
      })
    ).id;

  const createInvoice = async () => {
    sequence += 1;
    const customer = await prisma.customer.create({
      data: {
        taxId: `${taxIdPrefix}-${sequence}`,
        legalName: 'Acme Logistics',
        address: 'Av. Siempre Viva 123, CDMX',
        contactEmail: `billing-${sequence}@reminder-repo.int`,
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
        dueDate: new Date('2026-11-12'),
      },
    });
    return {
      invoiceId: invoice.id,
      folio: invoice.folio,
      customerEmail: customer.contactEmail,
    };
  };

  const reminderFor = (
    invoiceId: string,
    changes: Partial<NewReminder> = {},
  ): NewReminder => ({
    invoiceId,
    collectionRunId: firstRunId,
    range: 'T_MINUS_2',
    channel: 'EMAIL',
    ...changes,
  });

  const remindersOf = (invoiceId: string) =>
    prisma.reminder.count({ where: { invoiceId } });

  beforeAll(async () => {
    prisma = new PrismaService();
    repository = new PrismaReminderRepository(prisma);
    firstRunId = await createFinishedRun();
    secondRunId = await createFinishedRun();
  });

  afterAll(async () => {
    const owned = { customer: { taxId: { startsWith: taxIdPrefix } } };
    await prisma.reminder.deleteMany({ where: { invoice: owned } });
    await prisma.invoice.deleteMany({ where: owned });
    await prisma.customer.deleteMany({
      where: { taxId: { startsWith: taxIdPrefix } },
    });
    await prisma.collectionRun.deleteMany({
      where: { startedAt: RUN_STARTED_AT },
    });
    await prisma.$disconnect();
  });

  describe('rung 1: record(reminder) creates the row with reminder.create and maps it to the domain model', () => {
    it('returns the stored reminder, queued and not sent yet (R6)', async () => {
      const { invoiceId } = await createInvoice();

      const reminder = await repository.record(reminderFor(invoiceId));

      expect(reminder).toEqual({
        id: expect.any(String),
        invoiceId,
        collectionRunId: firstRunId,
        range: 'T_MINUS_2',
        channel: 'EMAIL',
        queuedAt: expect.any(Date),
        sentAt: null,
      });
    });

    it('records another range of the same invoice', async () => {
      const { invoiceId } = await createInvoice();
      await repository.record(reminderFor(invoiceId, { range: 'T_MINUS_5' }));

      const reminder = await repository.record(
        reminderFor(invoiceId, { range: 'T_MINUS_2' }),
      );

      expect(reminder).toMatchObject({ range: 'T_MINUS_2' });
      expect(await remindersOf(invoiceId)).toBe(2);
    });
  });

  describe('rung 2: in record(), catch the P2002 unique error on (invoiceId, range) and return null (R2)', () => {
    it('returns null for a range already recorded for that invoice, even from another run', async () => {
      const { invoiceId } = await createInvoice();
      await repository.record(reminderFor(invoiceId));

      const again = await repository.record(
        reminderFor(invoiceId, { collectionRunId: secondRunId }),
      );

      expect(again).toBeNull();
      expect(await remindersOf(invoiceId)).toBe(1);
    });

    it('rethrows errors that do not come from the duplicate unchanged', async () => {
      await expect(
        repository.record(reminderFor(randomUUID())),
      ).rejects.toThrow();
    });
  });

  describe('rung 3: nothing new, the unique (invoiceId, range) decides between two runs that record at the same time (R2)', () => {
    it('stores exactly one of two concurrent records of the same range', async () => {
      const { invoiceId } = await createInvoice();

      const recorded = await Promise.all([
        repository.record(reminderFor(invoiceId)),
        repository.record(
          reminderFor(invoiceId, { collectionRunId: secondRunId }),
        ),
      ]);

      expect(recorded.filter((reminder) => reminder === null)).toHaveLength(1);
      expect(await remindersOf(invoiceId)).toBe(1);
    });
  });

  describe('rung 4: findForDelivery(reminderId) reads the reminder with its invoice and the customer of that invoice, and maps them to ReminderDelivery', () => {
    it('returns what the email needs: range, invoice data and customer contact', async () => {
      const { invoiceId, folio, customerEmail } = await createInvoice();
      const reminder = await repository.record(reminderFor(invoiceId));

      expect(await repository.findForDelivery(reminder!.id)).toEqual({
        reminderId: reminder!.id,
        range: 'T_MINUS_2',
        sentAt: null,
        invoiceStatus: 'PENDING',
        folio,
        dueDate: '2026-11-12',
        balance: '1160.00',
        currency: 'MXN',
        customerName: 'Acme Logistics',
        customerEmail,
      });
    });

    it('reads the current invoice status, so a payment made after queuing is visible (R4)', async () => {
      const { invoiceId } = await createInvoice();
      const reminder = await repository.record(reminderFor(invoiceId));
      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { status: 'PAID', balance: '0.00' },
      });

      expect(await repository.findForDelivery(reminder!.id)).toMatchObject({
        invoiceStatus: 'PAID',
        balance: '0.00',
      });
    });
  });

  describe('rung 5: in findForDelivery(), return null when the reminder does not exist', () => {
    it('returns null for an unknown reminder id', async () => {
      expect(await repository.findForDelivery(randomUUID())).toBeNull();
    });
  });

  describe('rung 6: markSent(reminderId, sentAt) updates the sentAt of that reminder (R6)', () => {
    it('keeps the sent date as evidence, visible in the next findForDelivery', async () => {
      const { invoiceId } = await createInvoice();
      const reminder = await repository.record(reminderFor(invoiceId));

      await repository.markSent(reminder!.id, SENT_AT);

      expect(await repository.findForDelivery(reminder!.id)).toMatchObject({
        sentAt: SENT_AT,
      });
    });
  });
});
