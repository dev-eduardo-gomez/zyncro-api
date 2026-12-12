import type { NewReminder, Reminder } from '../models/reminder.js';

export abstract class ReminderRepository {
  abstract record(reminder: NewReminder): Promise<Reminder | null>;
}
