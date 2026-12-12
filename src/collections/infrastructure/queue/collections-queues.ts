export const COLLECTION_RUNS_QUEUE = 'collection-runs';
export const PROCESS_COLLECTION_RUN_JOB = 'process-collection-run';

export interface CollectionRunJobData {
  collectionRunId: string;
}

export const REMINDERS_QUEUE = 'reminders';
export const DELIVER_REMINDER_JOB = 'deliver-reminder';

export interface ReminderJobData {
  reminderId: string;
}
