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
import { CollectionRunQueue } from '../src/collections/domain/ports/collection-run-queue.js';
import { assertMatchesContract } from './contract/openapi-contract.js';

if (existsSync('.env')) process.loadEnvFile();

const PROBLEM_JSON = /^application\/problem\+json/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNKNOWN_RUN_ID = '00000000-0000-4000-8000-000000000000';

class RecordingCollectionRunQueue extends CollectionRunQueue {
  readonly enqueued: string[] = [];

  enqueue(collectionRunId: string): Promise<void> {
    this.enqueued.push(collectionRunId);
    return Promise.resolve();
  }
}

describe('Collection runs (e2e), solved rung by rung from top to bottom', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let issuer: AccessTokenIssuer;
  const queue = new RecordingCollectionRunQueue();
  const ownedRunIds: string[] = [];

  const tokenFor = (role: Role) =>
    issuer.issue({
      sub: randomUUID(),
      email: `${role.toLowerCase()}@zyncro.test`,
      role,
    }).accessToken;

  const startRun = (role: Role) =>
    request(app.getHttpServer())
      .post('/collection-runs')
      .set('Authorization', `Bearer ${tokenFor(role)}`);

  const getRun = (id: string, role: Role = Role.CHECKER) =>
    request(app.getHttpServer())
      .get(`/collection-runs/${id}`)
      .set('Authorization', `Bearer ${tokenFor(role)}`);

  const remember = (id: unknown) => {
    if (typeof id === 'string') ownedRunIds.push(id);
    return id as string;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CollectionRunQueue)
      .useValue(queue)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    issuer = app.get(AccessTokenIssuer);

    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });

    const running = await prisma.collectionRun.count({
      where: { runningLock: true },
    });
    if (running > 0) {
      throw new Error(
        'A collection run is RUNNING in this database. Close it before running these tests, because only one run can hold the lock.',
      );
    }
  });

  afterEach(async () => {
    await prisma.collectionRun.deleteMany({
      where: { id: { in: ownedRunIds.splice(0) } },
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
  });

  describe('rung 1: POST /collection-runs calls StartCollectionRunUseCase with MANUAL and responds 202 with the run id (S4, R1)', () => {
    it.each([Role.CHECKER, Role.ADMIN])(
      'as %s, responds 202 with { id } in the contract shape',
      async (role) => {
        const response = await startRun(role);
        remember(response.body.id);

        assertMatchesContract('post', '/collection-runs', response);
        expect(response.status).toBe(202);
        expect(response.body).toEqual({ id: expect.stringMatching(UUID) });
      },
    );

    it('stores the run as RUNNING and MANUAL, and enqueues it with the same id', async () => {
      const response = await startRun(Role.CHECKER);
      const id = remember(response.body.id);

      expect(
        await prisma.collectionRun.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({ trigger: 'MANUAL', status: 'RUNNING' });
      expect(queue.enqueued).toContain(id);
    });
  });

  describe('rung 2: the controller does not catch CollectionRunInProgress; the Problem Details filter turns it into a 409 from the catalog (R3)', () => {
    it('responds 409 as Problem Details when a run is already in progress', async () => {
      const first = await startRun(Role.ADMIN);
      remember(first.body.id);

      const second = await startRun(Role.CHECKER);

      assertMatchesContract('post', '/collection-runs', second);
      expect(second.status).toBe(409);
      expect(second.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(second.body).toMatchObject({
        type: 'https://github.com/dev-eduardo-gomez/zyncro-api/blob/main/docs/errors.md#collection-run-in-progress',
        title: 'Collection run in progress',
        status: 409,
        instance: '/collection-runs',
      });
    });
  });

  describe('rung 3: GET /collection-runs/:collectionRunId calls GetCollectionRunUseCase and responds 200 with the run (S5)', () => {
    it('returns a RUNNING run with finishedAt and result set to null', async () => {
      const started = await startRun(Role.CHECKER);
      const id = remember(started.body.id);

      const response = await getRun(id);

      assertMatchesContract(
        'get',
        '/collection-runs/{collectionRunId}',
        response,
      );
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id,
        trigger: 'MANUAL',
        status: 'RUNNING',
        startedAt: expect.any(String),
        finishedAt: null,
        result: null,
      });
    });

    it('returns a COMPLETED run with its finish date and result', async () => {
      const completed = await prisma.collectionRun.create({
        data: {
          trigger: 'SCHEDULED',
          status: 'COMPLETED',
          runningLock: null,
          startedAt: new Date('2001-03-01T07:00:00.000Z'),
          finishedAt: new Date('2001-03-01T07:00:04.512Z'),
          invoicesChecked: 240,
          markedOverdue: 6,
          remindersQueued: 31,
        },
      });
      remember(completed.id);

      const response = await getRun(completed.id, Role.ADMIN);

      assertMatchesContract(
        'get',
        '/collection-runs/{collectionRunId}',
        response,
      );
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: completed.id,
        trigger: 'SCHEDULED',
        status: 'COMPLETED',
        startedAt: '2001-03-01T07:00:00.000Z',
        finishedAt: '2001-03-01T07:00:04.512Z',
        result: { invoicesChecked: 240, markedOverdue: 6, remindersQueued: 31 },
      });
    });
  });

  describe('rung 4: nothing new, the use case NotFoundException arrives as a 404', () => {
    it('responds 404 as Problem Details for a run that does not exist', async () => {
      const response = await getRun(UNKNOWN_RUN_ID);

      assertMatchesContract(
        'get',
        '/collection-runs/{collectionRunId}',
        response,
      );
      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    });
  });

  describe('rung 5: @Roles(ADMIN, CHECKER) on the controller keeps MAKER out (R7)', () => {
    it('responds 403 to MAKER on POST /collection-runs and opens no run', async () => {
      const before = queue.enqueued.length;

      const response = await startRun(Role.MAKER);

      assertMatchesContract('post', '/collection-runs', response);
      expect(response.status).toBe(403);
      expect(queue.enqueued).toHaveLength(before);
      expect(
        await prisma.collectionRun.count({ where: { runningLock: true } }),
      ).toBe(0);
    });

    it('responds 403 to MAKER on GET /collection-runs/:collectionRunId', async () => {
      const response = await getRun(UNKNOWN_RUN_ID, Role.MAKER);

      assertMatchesContract(
        'get',
        '/collection-runs/{collectionRunId}',
        response,
      );
      expect(response.status).toBe(403);
    });
  });
});
