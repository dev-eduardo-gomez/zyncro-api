import {
  AUDIT_CHAIN_BATCH_SIZE,
  VerifyAuditChainUseCase,
} from './verify-audit-chain.use-case.js';
import { AuditEventRepository } from '../domain/ports/audit-event-repository.js';
import { hashAuditEvent } from '../domain/services/hash-audit-event.js';
import {
  GENESIS_HASH,
  type AuditEvent,
  type AuditEventContent,
  type AuditEventPage,
} from '../domain/models/audit-event.js';

const BATCH = AUDIT_CHAIN_BATCH_SIZE;

interface BatchRequest {
  readonly afterSequence: number | null;
  readonly limit: number;
}

class FakeAuditEventRepository extends AuditEventRepository {
  readonly requests: BatchRequest[] = [];

  constructor(private readonly events: readonly AuditEvent[]) {
    super();
  }

  findPage(): Promise<AuditEventPage> {
    throw new Error('Not used by VerifyAuditChainUseCase');
  }

  findChainBatch(
    afterSequence: number | null,
    limit: number,
  ): Promise<AuditEvent[]> {
    this.requests.push({ afterSequence, limit });
    return Promise.resolve(
      this.events
        .filter(
          (event) => afterSequence === null || event.sequence > afterSequence,
        )
        .slice(0, limit),
    );
  }
}

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

const buildChain = (sequences: readonly number[]): AuditEvent[] => {
  const chain: AuditEvent[] = [];
  let prevHash = GENESIS_HASH;
  for (const sequence of sequences) {
    const content: AuditEventContent = {
      id: `event-${sequence}`,
      occurredAt: new Date('2026-11-20T12:00:00.000Z'),
      actorId: 'actor-1',
      module: 'invoices',
      action: 'payment.created',
      resourceType: 'Payment',
      resourceId: `payment-${sequence}`,
      details: { invoiceId: 'invoice-1', amount: '100.00' },
      prevHash,
    };
    const hash = hashAuditEvent(content);
    chain.push({ ...content, sequence, hash });
    prevHash = hash;
  }
  return chain;
};

const verify = (events: readonly AuditEvent[]) => {
  const repository = new FakeAuditEventRepository(events);
  const useCase = new VerifyAuditChainUseCase(repository);
  return { repository, result: useCase.execute() };
};

describe('VerifyAuditChainUseCase', () => {
  it('reports an empty chain as valid with no events checked', async () => {
    const { result } = verify([]);

    expect(await result).toEqual({
      valid: true,
      checkedEvents: 0,
      firstBrokenEvent: null,
    });
  });

  it('reports a chain longer than one batch as valid and counts every event', async () => {
    const { result } = verify(buildChain(range(1, 2 * BATCH + 1)));

    expect(await result).toEqual({
      valid: true,
      checkedEvents: 2 * BATCH + 1,
      firstBrokenEvent: null,
    });
  });

  it('asks for each batch after the last sequence of the previous one', async () => {
    const { repository, result } = verify(buildChain(range(1, 2 * BATCH + 1)));

    await result;

    expect(repository.requests.slice(0, 3)).toEqual([
      { afterSequence: null, limit: BATCH },
      { afterSequence: BATCH, limit: BATCH },
      { afterSequence: 2 * BATCH, limit: BATCH },
    ]);
  });

  it('follows sequences with gaps left by rolled-back transactions', async () => {
    const { result } = verify(buildChain([1, ...range(3, BATCH + 5)]));

    expect(await result).toEqual({
      valid: true,
      checkedEvents: BATCH + 4,
      firstBrokenEvent: null,
    });
  });

  it('reports a tampered event in a later batch and stops reading', async () => {
    const chain = buildChain(range(1, 3 * BATCH));
    const tamperedIndex = BATCH + 3;
    chain[tamperedIndex] = {
      ...chain[tamperedIndex],
      details: { invoiceId: 'invoice-1', amount: '999.00' },
    };
    const { repository, result } = verify(chain);

    expect(await result).toEqual({
      valid: false,
      checkedEvents: BATCH + 4,
      firstBrokenEvent: {
        sequence: BATCH + 4,
        id: `event-${BATCH + 4}`,
        reason: 'HASH_MISMATCH',
      },
    });
    expect(repository.requests).toHaveLength(2);
  });
});
