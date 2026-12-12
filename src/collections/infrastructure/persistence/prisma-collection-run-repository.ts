import { Injectable } from '@nestjs/common';
import type {
  CollectionRun,
  CollectionRunResult,
  CollectionRunTrigger,
} from '../../domain/models/collection-run.js';
import { CollectionRunRepository } from '../../domain/ports/collection-run-repository.js';
import { PrismaService } from '../../../shared/infrastructure/persistence/prisma/prisma.service.js';
import {
  Prisma,
  type CollectionRun as CollectionRunRow,
} from '../../../generated/prisma/client.js';
import { CollectionRunInProgress } from '../../domain/errors/collection-run-in-progress.error.js';

const resultOf = (row: CollectionRunRow): CollectionRunResult | null => {
  if (
    row.invoicesChecked === null ||
    row.markedOverdue === null ||
    row.remindersQueued === null
  )
    return null;

  return {
    invoicesChecked: row.invoicesChecked,
    markedOverdue: row.markedOverdue,
    remindersQueued: row.remindersQueued,
  };
};
const toDomain = (row: CollectionRunRow): CollectionRun => {
  return {
    id: row.id,
    trigger: row.trigger,
    status: row.status,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    result: resultOf(row),
  };
};

@Injectable()
export class PrismaCollectionRunRepository extends CollectionRunRepository {
  constructor(private readonly prismaService: PrismaService) {
    super();
  }

  async start(
    trigger: CollectionRunTrigger,
    startedAt: Date,
  ): Promise<CollectionRun> {
    try {
      const created = await this.prismaService.collectionRun.create({
        data: {
          trigger,
          startedAt,
        },
      });

      return toDomain(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new CollectionRunInProgress();
      }

      throw error;
    }
  }

  async complete(
    id: string,
    result: CollectionRunResult,
    finishedAt: Date,
  ): Promise<void> {
    await this.prismaService.collectionRun.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        runningLock: null,
        finishedAt,
        invoicesChecked: result.invoicesChecked,
        markedOverdue: result.markedOverdue,
        remindersQueued: result.remindersQueued,
      },
    });
  }

  async fail(id: string, finishedAt: Date): Promise<void> {
    await this.prismaService.collectionRun.update({
      where: { id },
      data: {
        status: 'FAILED',
        runningLock: null,
        finishedAt,
      },
    });
  }

  async findById(id: string): Promise<CollectionRun | null> {
    const collectionRun = await this.prismaService.collectionRun.findUnique({
      where: { id },
    });

    if (collectionRun === null) return null;

    return toDomain(collectionRun);
  }
}
