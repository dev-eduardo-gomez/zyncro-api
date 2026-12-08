import { Injectable } from '@nestjs/common';
import { Clock } from '../../shared/domain/ports/clock.js';
import { ReminderMailer } from '../domain/ports/reminder-mailer.js';
import { ReminderRepository } from '../domain/ports/reminder-repository.js';
import { buildReminderEmail } from '../domain/services/build-reminder-email.js';
import { canReceiveReminders } from '../domain/services/can-receive-reminders.js';

@Injectable()
export class DeliverReminderUseCase {
  constructor(
    private readonly reminderRepository: ReminderRepository,
    private readonly reminderMailer: ReminderMailer,
    private readonly clock: Clock,
  ) {}

  async execute(reminderId: string): Promise<void> {
    const reminder = await this.reminderRepository.findForDelivery(reminderId);
    if (reminder === null) return;
    if (reminder.sentAt) return;

    if (!canReceiveReminders(reminder.invoiceStatus)) return;

    const email = buildReminderEmail(reminder);
    await this.reminderMailer.send(email);

    await this.reminderRepository.markSent(reminderId, this.clock.now());
  }
}
