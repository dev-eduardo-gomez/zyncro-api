import { NotFoundException } from '@nestjs/common';
import type { CollectionRun } from '../domain/models/collection-run.js';
import { CollectionRunRepository } from '../domain/ports/collection-run-repository.js';
import { GetCollectionRunUseCase } from './get-collection-run.use-case.js';

const COMPLETED_RUN: CollectionRun = {
  id: 'run-1',
  trigger: 'SCHEDULED',
  status: 'COMPLETED',
  startedAt: new Date('2026-11-30T07:00:00.000Z'),
  finishedAt: new Date('2026-11-30T07:00:04.512Z'),
  result: { invoicesChecked: 240, markedOverdue: 6, remindersQueued: 31 },
};

class InMemoryCollectionRunRepository extends CollectionRunRepository {
  readonly lookedUp: string[] = [];

  constructor(private readonly runs: CollectionRun[]) {
    super();
  }

  start(): never {
    throw new Error('not used by GetCollectionRunUseCase');
  }

  complete(): never {
    throw new Error('not used by GetCollectionRunUseCase');
  }

  fail(): never {
    throw new Error('not used by GetCollectionRunUseCase');
  }

  findById(id: string): Promise<CollectionRun | null> {
    this.lookedUp.push(id);
    return Promise.resolve(this.runs.find((run) => run.id === id) ?? null);
  }
}

describe('GetCollectionRunUseCase, solved rung by rung from top to bottom', () => {
  describe('rung 1: execute(id) looks up the run with findById and returns it unchanged (S5)', () => {
    it('returns the run with its status and result', async () => {
      const repository = new InMemoryCollectionRunRepository([COMPLETED_RUN]);
      const useCase = new GetCollectionRunUseCase(repository);

      await expect(useCase.execute('run-1')).resolves.toEqual(COMPLETED_RUN);
      expect(repository.lookedUp).toEqual(['run-1']);
    });
  });

  describe('rung 2: when findById returns null, throws NotFoundException so the API responds 404', () => {
    it('rejects with NotFoundException when the run does not exist', async () => {
      const useCase = new GetCollectionRunUseCase(
        new InMemoryCollectionRunRepository([]),
      );

      await expect(useCase.execute('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
