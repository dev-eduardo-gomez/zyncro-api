import type {
  ReminderDelivery,
  ReminderEmail,
} from '../models/reminder-delivery.js';
import type { ReminderRange } from '../models/reminder.js';

const SUBJECT_ENDINGS: Record<ReminderRange, string> = {
  T_MINUS_5: 'is due in 5 days',
  T_MINUS_2: 'is due in 2 days',
  T_0: 'is due today',
  T_PLUS_3: 'is 3 days overdue',
  T_PLUS_7: 'is 7 days overdue',
};

export const buildReminderEmail = (
  delivery: ReminderDelivery,
): ReminderEmail => {
  const subject = `Invoice #${delivery.folio} ${SUBJECT_ENDINGS[delivery.range]}`;

  return {
    to: delivery.customerEmail,
    subject,
    text: `Hello ${delivery.customerName}, invoice #${delivery.folio} is due on ${delivery.dueDate} with a balance of ${delivery.balance} ${delivery.currency}`,
  };
};
