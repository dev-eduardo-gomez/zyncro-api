import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { ClockModule } from '../shared/infrastructure/time/clock.module.js';
import { mailConfig } from './infrastructure/mail/mail.config.js';
import {
  COLLECTION_RUNS_QUEUE,
  REMINDERS_QUEUE,
} from './infrastructure/queue/collections-queues.js';
import { StartCollectionRunUseCase } from './application/start-collection-run.use-case.js';
import { ProcessCollectionRunUseCase } from './application/process-collection-run.use-case.js';
import { DeliverReminderUseCase } from './application/deliver-reminder.use-case.js';
import { CollectionRunRepository } from './domain/ports/collection-run-repository.js';
import { CollectionInvoiceRepository } from './domain/ports/collection-invoice-repository.js';
import { ReminderRepository } from './domain/ports/reminder-repository.js';
import { ReminderMailer } from './domain/ports/reminder-mailer.js';
import { CollectionRunQueue } from './domain/ports/collection-run-queue.js';
import { ReminderQueue } from './domain/ports/reminder-queue.js';
import { PrismaCollectionRunRepository } from './infrastructure/persistence/prisma-collection-run-repository.js';
import { PrismaCollectionInvoiceRepository } from './infrastructure/persistence/prisma-collection-invoice-repository.js';
import { PrismaReminderRepository } from './infrastructure/persistence/prisma-reminder-repository.js';
import { SmtpReminderMailer } from './infrastructure/mail/smtp-reminder-mailer.js';
import { BullMqCollectionRunQueue } from './infrastructure/queue/bullmq-collection-run-queue.js';
import { BullMqReminderQueue } from './infrastructure/queue/bullmq-reminder-queue.js';
import { CollectionRunProcessor } from './infrastructure/queue/collection-run.processor.js';
import { ReminderProcessor } from './infrastructure/queue/reminder.processor.js';
import { CollectionRunScheduler } from './infrastructure/schedule/collection-run.scheduler.js';
import { CollectionRunsController } from './infrastructure/http/collection-runs.controller.js';
import { GetCollectionRunUseCase } from './application/get-collection-run.use-case.js';

@Module({
  imports: [
    ClockModule,
    ConfigModule.forFeature(mailConfig),
    BullModule.registerQueue(
      { name: COLLECTION_RUNS_QUEUE },
      { name: REMINDERS_QUEUE },
    ),
  ],
  controllers: [CollectionRunsController],
  providers: [
    StartCollectionRunUseCase,
    GetCollectionRunUseCase,
    ProcessCollectionRunUseCase,
    DeliverReminderUseCase,
    CollectionRunProcessor,
    ReminderProcessor,
    CollectionRunScheduler,
    {
      provide: CollectionRunRepository,
      useClass: PrismaCollectionRunRepository,
    },
    {
      provide: CollectionInvoiceRepository,
      useClass: PrismaCollectionInvoiceRepository,
    },
    {
      provide: ReminderRepository,
      useClass: PrismaReminderRepository,
    },
    {
      provide: ReminderMailer,
      useClass: SmtpReminderMailer,
    },
    {
      provide: CollectionRunQueue,
      useClass: BullMqCollectionRunQueue,
    },
    {
      provide: ReminderQueue,
      useClass: BullMqReminderQueue,
    },
  ],
})
export class CollectionsModule {}
