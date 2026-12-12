import type { ReminderEmail } from '../models/reminder-delivery.js';

export abstract class ReminderMailer {
  abstract send(email: ReminderEmail): Promise<void>;
}
