import { ListAuditEventsUseCase } from './list-audit-events.use-case.js';
import { AuditEventRepository } from '../domain/ports/audit-event-repository.js';
import type {
  AuditEvent,
  AuditEventPage,
  AuditEventPageRequest,
} from '../domain/models/audit-event.js';

class FakeAuditEventRepository extends AuditEventRepository {
  received: AuditEventPageRequest | null = null;

  constructor(private readonly page: AuditEventPage) {
    super();
  }

  findPage(request: AuditEventPageRequest): Promise<AuditEventPage> {
    this.received = request;
    return Promise.resolve(this.page);
  }

  findChainBatch(): Promise<AuditEvent[]> {
    throw new Error('Not used by ListAuditEventsUseCase');
  }
}

const event = (sequence: number): AuditEvent => ({
  sequence,
  id: `event-${sequence}`,
  occurredAt: new Date('2026-11-20T12:00:00.000Z'),
  actorId: 'actor-1',
  module: 'invoices',
  action: 'payment.created',
  resourceType: 'Payment',
  resourceId: `payment-${sequence}`,
  details: { invoiceId: 'invoice-1', amount: '100.00' },
  prevHash: 'a'.repeat(64),
  hash: 'b'.repeat(64),
});

const pageRequest: AuditEventPageRequest = {
  filter: {
    module: 'invoices',
    actorId: 'actor-1',
    action: 'payment.created',
    occurredFrom: new Date('2026-11-01T00:00:00.000Z'),
    occurredTo: new Date('2026-11-30T23:59:59.999Z'),
  },
  afterSequence: 42,
  limit: 2,
};

describe('ListAuditEventsUseCase', () => {
  it('passes the filter, cursor and limit to the repository unchanged', async () => {
    const repository = new FakeAuditEventRepository({
      items: [],
      nextSequence: null,
    });
    const useCase = new ListAuditEventsUseCase(repository);

    await useCase.execute(pageRequest);

    expect(repository.received).toEqual(pageRequest);
  });

  it('returns the page exactly as the repository found it', async () => {
    const page: AuditEventPage = {
      items: [event(41), event(40)],
      nextSequence: 40,
    };
    const useCase = new ListAuditEventsUseCase(
      new FakeAuditEventRepository(page),
    );

    const result = await useCase.execute(pageRequest);

    expect(result).toEqual(page);
  });
});
