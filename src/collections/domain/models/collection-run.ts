export type CollectionRunTrigger = 'MANUAL' | 'SCHEDULED';

export type CollectionRunStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface CollectionRunResult {
  readonly invoicesChecked: number;
  readonly markedOverdue: number;
  readonly remindersQueued: number;
}

export interface CollectionRun {
  readonly id: string;
  readonly trigger: CollectionRunTrigger;
  readonly status: CollectionRunStatus;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly result: CollectionRunResult | null;
}
