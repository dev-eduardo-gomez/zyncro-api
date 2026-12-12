import type { NewReminder, Reminder } from '../models/reminder.js';
import type { ReminderDelivery } from '../models/reminder-delivery.js';

export abstract class ReminderRepository {
  abstract record(reminder: NewReminder): Promise<Reminder | null>;
  abstract findForDelivery(
    reminderId: string,
  ): Promise<ReminderDelivery | null>;
  abstract markSent(reminderId: string, sentAt: Date): Promise<void>;
}
