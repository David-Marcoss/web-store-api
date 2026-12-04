import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { PrismaService } from './../src/database/PrismaService.js';
import type { TxClient } from './../src/database/PrismaTransactionType.js';
import { createE2eApp } from './create-e2e-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('queries PostgreSQL through the injected Prisma client and a transaction', async () => {
    const prisma = app.get(PrismaService);

    await expect(prisma.$queryRaw`SELECT 1 AS value`).resolves.toEqual([
      { value: 1 },
    ]);
    await expect(
      prisma.$transaction((tx: TxClient) => tx.$queryRaw`SELECT 2 AS value`),
    ).resolves.toEqual([{ value: 2 }]);
  });

  afterAll(async () => {
    await app?.close();
  });
});
