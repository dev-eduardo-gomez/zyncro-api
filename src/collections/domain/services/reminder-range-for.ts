import { computeDueDate } from '../../../invoices/domain/services/compute-due-date.js';
import type { ReminderRange } from '../models/reminder.js';

const RANGE_OFFSETS: ReadonlyArray<readonly [ReminderRange, number]> = [
  ['T_MINUS_5', -5],
  ['T_MINUS_2', -2],
  ['T_0', 0],
  ['T_PLUS_3', 3],
  ['T_PLUS_7', 7],
];

export const reminderRangeFor = (
  dueDate: string,
  today: string,
): ReminderRange | null => {
  const match = RANGE_OFFSETS.find(
    ([, offset]) => computeDueDate(new Date(dueDate), offset) === today,
  );
  return match ? match[0] : null;
};
