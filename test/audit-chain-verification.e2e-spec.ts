import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type AuditEvent as AuditEventRow,
} from '../src/generated/prisma/client.js';
import { AppModule } from '../src/app.module.js';
import { AccessTokenIssuer } from '../src/auth/domain/ports/access-token-issuer.js';
import { Role } from '../src/auth/domain/models/role.js';
import { assertMatchesContract } from './contract/openapi-contract.js';

if (existsSync('.env')) process.loadEnvFile();

const PATH = '/audit-events/verification';
const PROBLEM_JSON = /^application\/problem\+json/;
const TAX_ID_PREFIX = `TEST-AUDIT-VERIFY-${Date.now()}`;

describe('Audit chain verification (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let issuer: AccessTokenIssuer;
  let audited: AuditEventRow;

  const tokenFor = (role: Role) =>
    issuer.issue({
      sub: randomUUID(),
      email: `${role.toLowerCase()}@zyncro.test`,
      role,
    }).accessToken;

  const as = (token: string, method: 'get' | 'post', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`);

  const verify = (role: Role = Role.CHECKER) => as(tokenFor(role), 'get', PATH);

  const eventsUpTo = (sequence: bigint) =>
    prisma.auditEvent.count({ where: { sequence: { lte: sequence } } });

  const withTamperedEvent = async (
    tamper: Pick<AuditEventRow, 'prevHash'> | { details: object },
    check: () => Promise<void>,
  ) => {
    await prisma.auditEvent.update({ where: { id: audited.id }, data: tamper });
    try {
      await check();
    } finally {
      await prisma.auditEvent.update({
        where: { id: audited.id },
        data: {
          prevHash: audited.prevHash,
          details: audited.details as object,
        },
      });
    }
  };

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

    const maker = tokenFor(Role.MAKER);
    const customer = await as(maker, 'post', '/customers').send({
      taxId: TAX_ID_PREFIX,
      legalName: 'Audit Verify Corp',
      address: 'Av. Siempre Viva 123, CDMX',
      contactEmail: 'billing@audit-verify.test',
      creditDays: 30,
    });
    const invoice = await as(maker, 'post', '/invoices').send({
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
    const payment = await as(
      maker,
      'post',
      `/invoices/${invoice.body.id}/payments`,
    ).send({ amount: '100.00' });
    audited = await prisma.auditEvent.findFirstOrThrow({
      where: { resourceId: payment.body.id },
    });
  });

  afterAll(async () => {
    await prisma.payment.deleteMany({
      where: { invoice: { customer: { taxId: TAX_ID_PREFIX } } },
    });
    await prisma.invoice.deleteMany({
      where: { customer: { taxId: TAX_ID_PREFIX } },
    });
    await prisma.customer.deleteMany({ where: { taxId: TAX_ID_PREFIX } });
    await prisma.$disconnect();
    await app.close();
  });

  it('reports an untouched chain as valid and walks every event', async () => {
    const storedBefore = await prisma.auditEvent.count();

    const response = await verify();

    assertMatchesContract('get', PATH, response);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      valid: true,
      checkedEvents: expect.any(Number),
      firstBrokenEvent: null,
    });
    expect(response.body.checkedEvents).toBeGreaterThanOrEqual(storedBefore);
  });

  it.each([Role.CHECKER, Role.ADMIN])(
    'lets %s verify the chain',
    async (role) => {
      const response = await verify(role);

      assertMatchesContract('get', PATH, response);
      expect(response.status).toBe(200);
    },
  );

  it('rejects a MAKER with 403', async () => {
    const response = await verify(Role.MAKER);

    assertMatchesContract('get', PATH, response);
    expect(response.status).toBe(403);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
  });

  it('reports an event whose content was edited in the database', async () => {
    await withTamperedEvent(
      {
        details: {
          ...(audited.details as Record<string, unknown>),
          amount: '999.00',
        },
      },
      async () => {
        const response = await verify();

        assertMatchesContract('get', PATH, response);
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
          valid: false,
          checkedEvents: await eventsUpTo(audited.sequence),
          firstBrokenEvent: {
            sequence: Number(audited.sequence),
            id: audited.id,
            reason: 'HASH_MISMATCH',
          },
        });
      },
    );
  });

  it('reports an event whose link was edited in the database', async () => {
    await withTamperedEvent({ prevHash: 'f'.repeat(64) }, async () => {
      const response = await verify();

      assertMatchesContract('get', PATH, response);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        valid: false,
        checkedEvents: await eventsUpTo(audited.sequence),
        firstBrokenEvent: {
          sequence: Number(audited.sequence),
          id: audited.id,
          reason: 'PREV_HASH_MISMATCH',
        },
      });
    });
  });

  it('reports the chain as valid again once the event is restored', async () => {
    const response = await verify();

    expect(response.status).toBe(200);
    expect(response.body.valid).toBe(true);
  });
});
