import type {
  CollectionRun,
  CollectionRunResult,
  CollectionRunTrigger,
} from '../models/collection-run.js';

export abstract class CollectionRunRepository {
  abstract start(
    trigger: CollectionRunTrigger,
    startedAt: Date,
  ): Promise<CollectionRun>;
  abstract complete(
    id: string,
    result: CollectionRunResult,
    finishedAt: Date,
  ): Promise<void>;
  abstract fail(id: string, finishedAt: Date): Promise<void>;
  abstract findById(id: string): Promise<CollectionRun | null>;
}
