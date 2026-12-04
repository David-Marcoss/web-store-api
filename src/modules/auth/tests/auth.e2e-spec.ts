import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createE2eApp } from '../../../../test/create-e2e-app.js';
import { createE2eUser } from '../../../../test/create-e2e-user.js';
import { PrismaService } from '../../../database/PrismaService.js';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { ProductFactory } from '../../products/products.factory.js';

describe('Authentication and product permissions (e2e)', () => {
  const route = '/api/v1/products';
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  let admin: Awaited<ReturnType<typeof createE2eUser>>;
  let client: Awaited<ReturnType<typeof createE2eUser>>;
  let productId: string;
  let productName: string;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
    admin = await createE2eUser(app);
    client = await createE2eUser(app, UserPermissionPreset.CLIENT);
  });

  beforeEach(async () => {
    productName = `e2e-auth-product-${randomUUID()}`;
    const product = await prisma.products.create({
      data: ProductFactory.build({ name: productName }),
    });
    productId = product.id;
  });

  afterEach(async () => {
    if (productName) {
      await prisma.products.deleteMany({
        where: { name: { startsWith: productName } },
      });
    }
    if (admin) {
      await prisma.user.update({
        where: { id: admin.id },
        data: {
          userPermissionPreset: UserPermissionPreset.ADMIN,
          status: Status.ACTIVE,
          deletedAt: null,
        },
      });
    }
  });

  afterAll(async () => {
    try {
      const ids = [admin?.id, client?.id].filter((id): id is string =>
        Boolean(id),
      );
      if (prisma && ids.length) {
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
    } finally {
      await app?.close();
    }
  });

  it.each(['ADMIN', 'CLIENT'] as const)(
    'logs in a persisted %s without authentication',
    async (role) => {
      const user = role === 'ADMIN' ? admin : client;
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: user.email, password: user.password })
        .expect(200);

      expect(response.body).toEqual({
        authToken: expect.any(String),
        userId: user.id,
        userPermissionPreset: role,
        firstName: null,
        lastName: null,
      });
      expect(jwt.verify(response.body.authToken).sub).toBe(user.id);
    },
  );

  it('rejects invalid credentials', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: admin.email, password: 'incorrect' })
      .expect(401);
    expect(response.body.message).toBe('Invalid credentials');
  });

  it('validates the public login payload', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({})
      .expect(400);
  });

  it('allows anonymous product listing and detail reads', async () => {
    const list = await request(app.getHttpServer())
      .get(route)
      .query({ search: productName })
      .expect(200);
    expect(list.body).toMatchObject([{ id: productId }]);
    await request(app.getHttpServer()).get(`${route}/${productId}`).expect(200);
  });

  it.each(['post', 'put', 'delete'] as const)(
    'requires an admin on product %s',
    async (method) => {
      const url = method === 'post' ? route : `${route}/${productId}`;
      const payload = ProductFactory.build({ name: `${productName}-new` });

      await request(app.getHttpServer())[method](url).send(payload).expect(401);
      await request(app.getHttpServer())
        [method](url)
        .set('Authorization', `Bearer ${client.authToken}`)
        .send(payload)
        .expect(403);
      expect(
        await prisma.products.findUnique({ where: { id: productId } }),
      ).toMatchObject({ name: productName });
      expect(
        await prisma.products.count({ where: { name: payload.name } }),
      ).toBe(0);

      await request(app.getHttpServer())
        [method](url)
        .set('Authorization', `Bearer ${admin.authToken}`)
        .send(payload)
        .expect(method === 'post' ? 201 : 200);
    },
  );

  it('rejects inactive accounts at login and on protected routes using their existing token', async () => {
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: Status.INACTIVE },
    });
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: admin.email, password: admin.password })
      .expect(401);
    expect(response.body.message).toBe('User account is not active');
    await request(app.getHttpServer())
      .delete(`${route}/${productId}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(401);
  });

  it('rejects soft-deleted accounts at login and on protected routes', async () => {
    await prisma.user.update({
      where: { id: admin.id },
      data: { deletedAt: new Date() },
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: admin.email, password: admin.password })
      .expect(401);
    await request(app.getHttpServer())
      .delete(`${route}/${productId}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(401);
  });

  it('revokes administrator access when the current database role changes', async () => {
    await prisma.user.update({
      where: { id: admin.id },
      data: { userPermissionPreset: UserPermissionPreset.CLIENT },
    });
    await request(app.getHttpServer())
      .delete(`${route}/${productId}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(403);
  });

  it('rejects invalid, expired, wrong-signature and unknown-user tokens', async () => {
    const tokens = [
      'invalid',
      jwt.sign({ sub: admin.id }, { expiresIn: -1 }),
      jwt.sign({ sub: admin.id }, { secret: 'another-secret' }),
      jwt.sign({ sub: randomUUID() }),
    ];
    for (const token of tokens) {
      await request(app.getHttpServer())
        .delete(`${route}/${productId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    }
  });
});
