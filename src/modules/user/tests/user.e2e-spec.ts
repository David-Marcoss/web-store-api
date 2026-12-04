import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { compare, hash } from 'bcrypt';
import request from 'supertest';
import { createE2eApp } from '../../../../test/create-e2e-app.js';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { UserFactory } from '../user.factory.js';

describe('Users and ownership (e2e)', () => {
  const route = '/api/v1/user';
  let app: INestApplication;
  let prisma: PrismaService;
  let prefix: string;
  let passwordHash: string;
  const password = 'secret123';
  type Fixture = { id: string; email: string; authToken: string };
  let admin: Fixture;
  let owner: Fixture;
  let other: Fixture;

  async function makeUser(role: UserPermissionPreset): Promise<Fixture> {
    const user = await prisma.user.create({
      data: {
        email: `${prefix}-${randomUUID().slice(0, 8)}@example.com`,
        password: passwordHash,
        firstName: role,
        lastName: 'User',
        userPermissionPreset: role,
      },
    });
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: user.email, password })
      .expect(200);
    return {
      id: user.id,
      email: user.email,
      authToken: String(response.body.authToken),
    };
  }

  function registration() {
    return UserFactory.build({ email: `${prefix}-new@example.com` });
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    passwordHash = await hash(password, 4);
  });

  beforeEach(async () => {
    prefix = `e2e-users-${randomUUID()}`;
    admin = await makeUser(UserPermissionPreset.ADMIN);
    owner = await makeUser(UserPermissionPreset.CLIENT);
    other = await makeUser(UserPermissionPreset.CLIENT);
  });

  afterEach(async () => {
    if (prisma && prefix) {
      await prisma.user.deleteMany({
        where: { email: { startsWith: prefix } },
      });
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(['', '/client'])(
    'publicly registers only a client on POST /user%s and allows login',
    async (suffix) => {
      const data = registration();
      const response = await request(app.getHttpServer())
        .post(`${route}${suffix}`)
        .send(data)
        .expect(201);

      expect(response.body).toMatchObject({
        email: data.email,
        firstName: data.firstName,
        userPermissionPreset: 'CLIENT',
        status: 'ACTIVE',
        name: 'Test User',
        hasPassword: true,
      });
      expect(response.body).not.toHaveProperty('password');
      const stored = await prisma.user.findUniqueOrThrow({
        where: { email: data.email },
      });
      expect(stored.userPermissionPreset).toBe('CLIENT');
      expect(await compare(data.password, stored.password!)).toBe(true);
      await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: data.email, password: data.password })
        .expect(200);
    },
  );

  it('accepts an explicit CLIENT role even when an admin calls the public registration', async () => {
    const response = await request(app.getHttpServer())
      .post(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send({ ...registration(), userPermissionPreset: 'CLIENT' })
      .expect(201);
    expect(response.body.userPermissionPreset).toBe('CLIENT');
  });

  it.each([undefined, 'admin', 'client'] as const)(
    'rejects public ADMIN registration with caller %s',
    async (caller) => {
      const operation = request(app.getHttpServer()).post(route);
      if (caller)
        operation.set(
          'Authorization',
          `Bearer ${caller === 'admin' ? admin.authToken : owner.authToken}`,
        );
      const data = { ...registration(), userPermissionPreset: 'ADMIN' };
      await operation.send(data).expect(400);
      expect(
        await prisma.user.findUnique({ where: { email: data.email } }),
      ).toBeNull();
    },
  );

  it.each([
    { firstName: '' },
    { email: 'invalid' },
    { password: 'short' },
    { userPermissionPreset: null },
    { userPermissionPreset: 'TEACHER' },
    { status: null },
    { id: 'injected' },
    { deletedAt: null },
    { companyId: 'injected' },
    { userPermissions: [] },
  ])(
    'rejects invalid registration and injected fields: %j',
    async (changes) => {
      await request(app.getHttpServer())
        .post(route)
        .send({ ...registration(), ...changes })
        .expect(400);
    },
  );

  it('rejects duplicate emails, including concurrent registrations', async () => {
    const data = registration();
    const responses = await Promise.all([
      request(app.getHttpServer()).post(route).send(data),
      request(app.getHttpServer()).post(route).send(data),
    ]);
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email: data.email } })).toBe(1);
  });

  it('requires authentication for all private operations', async () => {
    await request(app.getHttpServer()).get(`${route}/${owner.id}`).expect(401);
    await request(app.getHttpServer()).get(route).expect(401);
    await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .send({ firstName: 'Changed' })
      .expect(401);
    await request(app.getHttpServer())
      .delete(`${route}/${owner.id}`)
      .expect(401);
    await request(app.getHttpServer())
      .put(`${route}/reset-password/${owner.id}`)
      .send({ newPassword: 'changed123' })
      .expect(401);
  });

  it('allows a client to read and edit only their own data, without exposing the password', async () => {
    const before = await request(app.getHttpServer())
      .get(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    expect(before.body).toMatchObject({ id: owner.id, email: owner.email });
    expect(before.body).not.toHaveProperty('password');

    const data = {
      firstName: 'Changed',
      phone: '123456789',
      userPermissionPreset: 'CLIENT',
    };
    const updated = await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send(data)
      .expect(200);
    expect(updated.body).toMatchObject(data);
    expect(updated.body).not.toHaveProperty('password');
    expect(
      await prisma.user.findUnique({ where: { id: owner.id } }),
    ).toMatchObject(data);
  });

  it('isolates request user context across concurrent requests', async () => {
    const [first, second] = await Promise.all([
      request(app.getHttpServer())
        .get(`${route}/${owner.id}`)
        .set('Authorization', `Bearer ${owner.authToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get(`${route}/${other.id}`)
        .set('Authorization', `Bearer ${other.authToken}`)
        .expect(200),
    ]);
    expect(first.body.id).toBe(owner.id);
    expect(second.body.id).toBe(other.id);
  });

  it.each(['client', 'admin', 'missing'] as const)(
    'blocks every operation on another %s user for a client',
    async (target) => {
      const id =
        target === 'admin'
          ? admin.id
          : target === 'client'
            ? other.id
            : randomUUID();
      const auth = `Bearer ${owner.authToken}`;
      const before = await prisma.user.findUnique({ where: { id } });

      await request(app.getHttpServer())
        .get(`${route}/${id}`)
        .set('Authorization', auth)
        .expect(403);
      await request(app.getHttpServer())
        .put(`${route}/${id}`)
        .set('Authorization', auth)
        .send({ firstName: 'Hacked', password: 'hacked123' })
        .expect(403);
      await request(app.getHttpServer())
        .delete(`${route}/${id}`)
        .set('Authorization', auth)
        .expect(403);
      await request(app.getHttpServer())
        .put(`${route}/reset-password/${id}`)
        .set('Authorization', auth)
        .send({ newPassword: 'hacked123' })
        .expect(403);

      expect(await prisma.user.findUnique({ where: { id } })).toEqual(before);
    },
  );

  it('rejects self-promotion without applying the other update fields', async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: owner.id },
    });
    await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send({ firstName: 'Hacked', userPermissionPreset: 'ADMIN' })
      .expect(403);
    expect(await prisma.user.findUnique({ where: { id: owner.id } })).toEqual(
      before,
    );
  });

  it.each([
    { userPermissionPreset: null },
    { userPermissionPreset: 'OTHER' },
    { firstName: null },
    { password: null },
    { deletedAt: null },
  ])('rejects invalid private updates: %j', async (payload) => {
    await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send(payload)
      .expect(400);
  });

  it('limits client list data and totals to their own account regardless of filters', async () => {
    const ownList = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    expect(ownList.body.data).toMatchObject([{ id: owner.id }]);
    expect(ownList.body.data).toHaveLength(1);
    expect(ownList.body.meta.total).toBe(1);
    expect(ownList.body.data[0]).not.toHaveProperty('password');

    const filtered = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .query({ search: other.email, userPermissionPreset: 'CLIENT' })
      .expect(200);
    expect(filtered.body.data).toEqual([]);
    expect(filtered.body.meta.total).toBe(0);
    await request(app.getHttpServer())
      .get(`${route}/clients`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(403);
  });

  it('allows admins to read and edit another user, including the role', async () => {
    await request(app.getHttpServer())
      .get(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(200);
    const data = { firstName: 'Promoted', userPermissionPreset: 'ADMIN' };
    const updated = await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send(data)
      .expect(200);
    expect(updated.body).toMatchObject({ id: owner.id, ...data });
    expect(updated.body).not.toHaveProperty('password');
    expect(
      await prisma.user.findUnique({ where: { id: owner.id } }),
    ).toMatchObject(data);
    await request(app.getHttpServer())
      .get(`${route}/clients`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
  });

  it('allows an admin to edit another admin', async () => {
    const secondAdmin = await makeUser(UserPermissionPreset.ADMIN);
    await request(app.getHttpServer())
      .put(`${route}/${secondAdmin.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send({ firstName: 'Other admin' })
      .expect(200);
    expect(
      await prisma.user.findUnique({ where: { id: secondAdmin.id } }),
    ).toMatchObject({ firstName: 'Other admin' });
  });

  it('provides paginated admin lists and a client-only listing', async () => {
    const first = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ search: prefix.toUpperCase(), perPage: 2, page: 1 })
      .expect(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.meta).toMatchObject({
      total: 3,
      lastPage: 2,
      currentPage: 1,
      perPage: 2,
      prev: null,
      next: 2,
    });
    expect(first.body.data.every((user: object) => !('password' in user))).toBe(
      true,
    );
    const second = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ search: prefix, perPage: 2, page: 2 })
      .expect(200);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.meta).toMatchObject({ prev: 1, next: null });

    const clients = await request(app.getHttpServer())
      .get(`${route}/clients`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ search: prefix })
      .expect(200);
    expect(
      clients.body.data.map((user: { id: string }) => user.id).sort(),
    ).toEqual([owner.id, other.id].sort());
    expect(clients.body.meta.total).toBe(2);
  });

  it.each([
    { page: 0 },
    { perPage: 0 },
    { perPage: 101 },
    { page: 'invalid' },
    { status: 'OTHER' },
  ])('validates list filters: %j', async (query) => {
    await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query(query)
      .expect(400);
  });

  it('prevents assigning an email already owned by another user', async () => {
    await request(app.getHttpServer())
      .put(`${route}/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send({ email: other.email })
      .expect(409);
    expect(
      await prisma.user.findUnique({ where: { id: owner.id } }),
    ).toMatchObject({ email: owner.email });
  });

  it.each(['update', 'reset'] as const)(
    'hashes a client own password through %s',
    async (method) => {
      const newPassword = 'changed123';
      await request(app.getHttpServer())
        .put(
          method === 'reset'
            ? `${route}/reset-password/${owner.id}`
            : `${route}/${owner.id}`,
        )
        .set('Authorization', `Bearer ${owner.authToken}`)
        .send(method === 'reset' ? { newPassword } : { password: newPassword })
        .expect(200);
      const stored = await prisma.user.findUniqueOrThrow({
        where: { id: owner.id },
      });
      expect(await compare(newPassword, stored.password!)).toBe(true);
      await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: owner.email, password })
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: owner.email, password: newPassword })
        .expect(200);
    },
  );

  it('allows an admin to reset another user password', async () => {
    await request(app.getHttpServer())
      .put(`${route}/reset-password/${other.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send({ newPassword: 'changed123' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: other.email, password: 'changed123' })
      .expect(200);
  });

  it.each(['self', 'other'] as const)(
    'soft deletes a user with authorized %s access and revokes login and token',
    async (target) => {
      const deleted = target === 'self' ? owner : other;
      const token = target === 'self' ? owner.authToken : admin.authToken;
      await request(app.getHttpServer())
        .delete(`${route}/${deleted.id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: deleted.id } }))
          .deletedAt,
      ).toBeInstanceOf(Date);
      await request(app.getHttpServer())
        .get(`${route}/${deleted.id}`)
        .set('Authorization', `Bearer ${admin.authToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`${route}/${deleted.id}`)
        .set('Authorization', `Bearer ${deleted.authToken}`)
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: deleted.email, password })
        .expect(401);
      const list = await request(app.getHttpServer())
        .get(route)
        .set('Authorization', `Bearer ${admin.authToken}`)
        .query({ search: prefix })
        .expect(200);
      expect(list.body.meta.total).toBe(2);
    },
  );

  it('returns 404 for admin operations on unknown users', async () => {
    const id = randomUUID();
    const auth = `Bearer ${admin.authToken}`;
    await request(app.getHttpServer())
      .get(`${route}/${id}`)
      .set('Authorization', auth)
      .expect(404);
    await request(app.getHttpServer())
      .put(`${route}/${id}`)
      .set('Authorization', auth)
      .send({ firstName: 'Changed' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`${route}/${id}`)
      .set('Authorization', auth)
      .expect(404);
    await request(app.getHttpServer())
      .put(`${route}/reset-password/${id}`)
      .set('Authorization', auth)
      .send({ newPassword: 'changed123' })
      .expect(404);
  });
});
