import { Injectable } from '@nestjs/common';
import { StartCollectionRunUseCase } from '../../application/start-collection-run.use-case.js';
import { Cron } from '@nestjs/schedule';
import { CollectionRunInProgress } from '../../domain/errors/collection-run-in-progress.error.js';

@Injectable()
export class CollectionRunScheduler {
  constructor(private readonly startCollectionRun: StartCollectionRunUseCase) {}

  @Cron('0 7 * * *', { name: 'nightly-collection-run', timeZone: 'UTC' })
  async startNightlyRun(): Promise<void> {
    try {
      await this.startCollectionRun.execute('SCHEDULED');
    } catch (error) {
      if (error instanceof CollectionRunInProgress) return;
      throw error;
    }
  }
}
