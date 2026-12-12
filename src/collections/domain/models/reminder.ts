export type ReminderRange =
  'T_MINUS_5' | 'T_MINUS_2' | 'T_0' | 'T_PLUS_3' | 'T_PLUS_7';

export type ReminderChannel = 'EMAIL';

export interface NewReminder {
  readonly invoiceId: string;
  readonly collectionRunId: string;
  readonly range: ReminderRange;
  readonly channel: ReminderChannel;
}

export interface Reminder extends NewReminder {
  readonly id: string;
  readonly queuedAt: Date;
  readonly sentAt: Date | null;
}
