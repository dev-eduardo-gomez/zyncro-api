export abstract class CollectionRunQueue {
  abstract enqueue(collectionRunId: string): Promise<void>;
}
