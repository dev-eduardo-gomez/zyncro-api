import { Injectable } from '@nestjs/common';
import { Clock } from '../../shared/domain/ports/clock.js';
import type {
  CollectionRun,
  CollectionRunTrigger,
} from '../domain/models/collection-run.js';
import { CollectionRunQueue } from '../domain/ports/collection-run-queue.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';

@Injectable()
export class StartCollectionRunUseCase {
  constructor(
    private readonly collectionRunRepository: CollectionRunRepository,
    private readonly collectionRunQueue: CollectionRunQueue,
    private readonly clock: Clock,
  ) {}

  async execute(trigger: CollectionRunTrigger): Promise<CollectionRun> {
    const collection = await this.collectionRunRepository.start(
      trigger,
      this.clock.now(),
    );

    try {
      await this.collectionRunQueue.enqueue(collection.id);
    } catch (error) {
      await this.collectionRunRepository.fail(collection.id, this.clock.now());
      throw error;
    }

    return collection;
  }
}
