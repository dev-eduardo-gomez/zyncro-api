import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { existsSync } from 'node:fs';
import { AppModule } from '../src/app.module.js';
import { StartCollectionRunUseCase } from '../src/collections/application/start-collection-run.use-case.js';
import { ProcessCollectionRunUseCase } from '../src/collections/application/process-collection-run.use-case.js';
import { DeliverReminderUseCase } from '../src/collections/application/deliver-reminder.use-case.js';
import { CollectionRunRepository } from '../src/collections/domain/ports/collection-run-repository.js';
import { CollectionInvoiceRepository } from '../src/collections/domain/ports/collection-invoice-repository.js';
import { ReminderRepository } from '../src/collections/domain/ports/reminder-repository.js';
import { ReminderMailer } from '../src/collections/domain/ports/reminder-mailer.js';
import { CollectionRunQueue } from '../src/collections/domain/ports/collection-run-queue.js';
import { ReminderQueue } from '../src/collections/domain/ports/reminder-queue.js';
import { PrismaCollectionRunRepository } from '../src/collections/infrastructure/persistence/prisma-collection-run-repository.js';
import { PrismaCollectionInvoiceRepository } from '../src/collections/infrastructure/persistence/prisma-collection-invoice-repository.js';
import { PrismaReminderRepository } from '../src/collections/infrastructure/persistence/prisma-reminder-repository.js';
import { SmtpReminderMailer } from '../src/collections/infrastructure/mail/smtp-reminder-mailer.js';
import { BullMqCollectionRunQueue } from '../src/collections/infrastructure/queue/bullmq-collection-run-queue.js';
import { BullMqReminderQueue } from '../src/collections/infrastructure/queue/bullmq-reminder-queue.js';
import { CollectionRunProcessor } from '../src/collections/infrastructure/queue/collection-run.processor.js';
import { ReminderProcessor } from '../src/collections/infrastructure/queue/reminder.processor.js';
import {
  COLLECTION_RUNS_QUEUE,
  REMINDERS_QUEUE,
} from '../src/collections/infrastructure/queue/collections-queues.js';

if (existsSync('.env')) process.loadEnvFile();

describe('Collections wiring (e2e), solved rung by rung from top to bottom', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('rung 1: CollectionsModule exists, is in AppModule and provides each port with its adapter', () => {
    it.each([
      [
        'CollectionRunRepository',
        CollectionRunRepository,
        PrismaCollectionRunRepository,
      ],
      [
        'CollectionInvoiceRepository',
        CollectionInvoiceRepository,
        PrismaCollectionInvoiceRepository,
      ],
      ['ReminderRepository', ReminderRepository, PrismaReminderRepository],
      ['ReminderMailer', ReminderMailer, SmtpReminderMailer],
      ['CollectionRunQueue', CollectionRunQueue, BullMqCollectionRunQueue],
      ['ReminderQueue', ReminderQueue, BullMqReminderQueue],
    ])('%s resolves to its adapter', (_name, port, adapter) => {
      expect(app.get(port, { strict: false })).toBeInstanceOf(adapter);
    });
  });

  describe('rung 2: the three use cases can be built with those adapters', () => {
    it.each([
      ['StartCollectionRunUseCase', StartCollectionRunUseCase],
      ['ProcessCollectionRunUseCase', ProcessCollectionRunUseCase],
      ['DeliverReminderUseCase', DeliverReminderUseCase],
    ])('%s resolves', (_name, useCase) => {
      expect(app.get(useCase, { strict: false })).toBeInstanceOf(useCase);
    });
  });

  describe('rung 3: the Redis connection is global and each worker listens to its queue', () => {
    it('CollectionRunProcessor listens to the collection runs queue', () => {
      const processor = app.get(CollectionRunProcessor, { strict: false });

      expect(processor.worker.name).toBe(COLLECTION_RUNS_QUEUE);
    });

    it('ReminderProcessor listens to the reminders queue', () => {
      const processor = app.get(ReminderProcessor, { strict: false });

      expect(processor.worker.name).toBe(REMINDERS_QUEUE);
    });
  });

  describe('rung 4: the nightly cron is scheduled when the app starts', () => {
    it('registers "nightly-collection-run" in the SchedulerRegistry', () => {
      const job = app
        .get(SchedulerRegistry)
        .getCronJob('nightly-collection-run');

      expect(job.cronTime.source).toBe('0 7 * * *');
    });
  });
});
