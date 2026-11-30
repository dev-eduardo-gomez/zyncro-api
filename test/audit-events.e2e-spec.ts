import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { AppModule } from '../src/app.module.js';
import { AccessTokenIssuer } from '../src/auth/domain/ports/access-token-issuer.js';
import { Role } from '../src/auth/domain/models/role.js';
import { assertMatchesContract } from './contract/openapi-contract.js';

if (existsSync('.env')) process.loadEnvFile();

const PROBLEM_JSON = /^application\/problem\+json/;
const TAX_ID_PREFIX = `TEST-AUDIT-${Date.now()}`;

const cursorFor = (payload: unknown) =>
  Buffer.from(JSON.stringify(payload)).toString('base64url');

describe('Audit events listing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let issuer: AccessTokenIssuer;
  const actorId = randomUUID();
  let invoiceId: string;
  let paymentIds: string[];

  const tokenFor = (role: Role, sub: string = randomUUID()) =>
    issuer.issue({ sub, email: `${role.toLowerCase()}@zyncro.test`, role })
      .accessToken;

  const as = (token: string, method: 'get' | 'post', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`);

  const list = (
    query: Record<string, string | number>,
    role: Role = Role.CHECKER,
  ) => as(tokenFor(role), 'get', '/audit-events').query(query);

  const createInvoice = async (token: string, suffix: string) => {
    const customer = await as(token, 'post', '/customers').send({
      taxId: `${TAX_ID_PREFIX}-${suffix}`,
      legalName: 'Audit Corp',
      address: 'Av. Siempre Viva 123, CDMX',
      contactEmail: `billing-${suffix}@audit.test`,
      creditDays: 30,
    });
    const invoice = await as(token, 'post', '/invoices').send({
      customerId: customer.body.id,
      currency: 'MXN',
      lineItems: [
        {
          description: 'Monthly subscription',
          quantity: 1,
          unitPrice: '1000.00',
          taxRate: 0.16,
        },
      ],
    });
    return invoice.body.id as string;
  };

  const pay = async (token: string, invoice: string, amount: string) => {
    const response = await as(
      token,
      'post',
      `/invoices/${invoice}/payments`,
    ).send({ amount });
    return response.body.id as string;
  };

  const resourceIds = (response: request.Response) =>
    response.body.items.map((item: { resourceId: string }) => item.resourceId);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    issuer = app.get(AccessTokenIssuer);

    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });

    const maker = tokenFor(Role.MAKER, actorId);
    invoiceId = await createInvoice(maker, 'main');
    paymentIds = [];
    for (let index = 0; index < 3; index += 1) {
      paymentIds.push(await pay(maker, invoiceId, '100.00'));
    }
  });

  afterAll(async () => {
    await prisma.payment.deleteMany({
      where: {
        invoice: { customer: { taxId: { startsWith: TAX_ID_PREFIX } } },
      },
    });
    await prisma.invoice.deleteMany({
      where: { customer: { taxId: { startsWith: TAX_ID_PREFIX } } },
    });
    await prisma.customer.deleteMany({
      where: { taxId: { startsWith: TAX_ID_PREFIX } },
    });
    await prisma.$disconnect();
    await app.close();
  });

  it('lists the events of an actor newest first, in the contract shape', async () => {
    const response = await list({ actorId });

    assertMatchesContract('get', '/audit-events', response);
    expect(response.status).toBe(200);
    expect(resourceIds(response)).toEqual([...paymentIds].reverse());
    expect(response.body.items[0]).toEqual({
      sequence: expect.any(Number),
      id: expect.any(String),
      occurredAt: expect.any(String),
      actorId,
      module: 'invoices',
      action: 'payment.created',
      resourceType: 'Payment',
      resourceId: paymentIds[2],
      details: {
        invoiceId,
        amount: '100.00',
        appliedAmount: '100.00',
        creditAmount: '0.00',
      },
      prevHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(response.body.nextCursor).toBeNull();
  });

  it.each([Role.CHECKER, Role.ADMIN])('lets %s read the log', async (role) => {
    const response = await list({ actorId }, role);

    assertMatchesContract('get', '/audit-events', response);
    expect(response.status).toBe(200);
  });

  it('rejects a MAKER with 403', async () => {
    const response = await list({ actorId }, Role.MAKER);

    assertMatchesContract('get', '/audit-events', response);
    expect(response.status).toBe(403);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
  });

  it('returns 20 events per page when no limit is given', async () => {
    const busyActor = randomUUID();
    const maker = tokenFor(Role.MAKER, busyActor);
    const invoice = await createInvoice(maker, 'default-limit');
    for (let index = 0; index < 21; index += 1) {
      await pay(maker, invoice, '1.00');
    }

    const response = await list({ actorId: busyActor });

    assertMatchesContract('get', '/audit-events', response);
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(20);
    expect(response.body.nextCursor).toEqual(expect.any(String));
  });

  it('walks every page with the cursor without repeating or skipping events', async () => {
    const first = await list({ actorId, limit: 2 });
    const second = await list({
      actorId,
      limit: 2,
      cursor: first.body.nextCursor,
    });

    for (const page of [first, second]) {
      assertMatchesContract('get', '/audit-events', page);
      expect(page.status).toBe(200);
    }
    expect([...resourceIds(first), ...resourceIds(second)]).toEqual(
      [...paymentIds].reverse(),
    );
    expect(first.body.nextCursor).toEqual(expect.any(String));
    expect(second.body.nextCursor).toBeNull();
  });

  describe('filters', () => {
    const all = () => [...paymentIds].reverse();
    const none = () => [];

    it.each([
      ['module', { module: 'invoices' }, all],
      ['a module with no events', { module: 'customers' }, none],
      ['action', { action: 'payment.created' }, all],
      ['an action with no events', { action: 'invoice.cancelled' }, none],
      ['occurredFrom', { occurredFrom: '2999-01-01T00:00:00.000Z' }, none],
      ['occurredTo', { occurredTo: '2000-01-01T00:00:00.000Z' }, none],
      [
        'an occurredFrom with a +hh:mm offset',
        { occurredFrom: '2000-01-01T02:00:00+02:00' },
        all,
      ],
      [
        'an occurredTo without milliseconds',
        { occurredTo: '2999-01-01T00:00:00Z' },
        all,
      ],
      [
        'a closed occurredAt range',
        {
          occurredFrom: '2000-01-01T00:00:00.000Z',
          occurredTo: '2999-01-01T00:00:00.000Z',
        },
        all,
      ],
    ])('applies %s', async (_case, filter, expected) => {
      const response = await list({ actorId, ...filter });

      assertMatchesContract('get', '/audit-events', response);
      expect(response.status).toBe(200);
      expect(resourceIds(response)).toEqual(expected());
    });
  });

  it.each([
    ['a limit of 0', { limit: 0 }, 'limit'],
    ['a limit over 100', { limit: 101 }, 'limit'],
    ['a fractional limit', { limit: '1.5' }, 'limit'],
    ['a non-numeric limit', { limit: 'abc' }, 'limit'],
    ['a cursor that was never issued', { cursor: 'not-a-cursor' }, 'cursor'],
    [
      'a cursor with a negative sequence',
      { cursor: cursorFor({ sequence: -1 }) },
      'cursor',
    ],
    [
      'a cursor with a fractional sequence',
      { cursor: cursorFor({ sequence: 1.5 }) },
      'cursor',
    ],
    ['an actorId that is not a UUID', { actorId: 'actor-1' }, 'actorId'],
    ['an empty module', { module: '' }, 'module'],
    ['an empty action', { action: '' }, 'action'],
    [
      'an occurredFrom that is not a date-time',
      { occurredFrom: '2026-13-01T00:00:00Z' },
      'occurredFrom',
    ],
    [
      'an occurredFrom without a time',
      { occurredFrom: '2026-11-01' },
      'occurredFrom',
    ],
    [
      'an occurredTo that is not a date',
      { occurredTo: 'yesterday' },
      'occurredTo',
    ],
    ['an unknown query parameter', { page: 2 }, 'page'],
  ])('answers 400 for %s', async (_case, query, field) => {
    const response = await list(query);

    assertMatchesContract('get', '/audit-events', response);
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(
      response.body.errors.map((error: { field: string }) => error.field),
    ).toContain(field);
  });
});
