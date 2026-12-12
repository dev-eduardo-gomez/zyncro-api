import { Injectable, NotFoundException } from '@nestjs/common';
import type { CollectionRun } from '../domain/models/collection-run.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';

@Injectable()
export class GetCollectionRunUseCase {
  constructor(
    private readonly collectionRunRepository: CollectionRunRepository,
  ) {}

  async execute(collectionRunId: string): Promise<CollectionRun> {
    const collectionRun =
      await this.collectionRunRepository.findById(collectionRunId);
    if (collectionRun === null) throw new NotFoundException();

    return collectionRun;
  }
}
