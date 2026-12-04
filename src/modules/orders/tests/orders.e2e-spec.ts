import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createE2eApp } from '../../../../test/create-e2e-app.js';
import { createE2eUser } from '../../../../test/create-e2e-user.js';
import { PrismaService } from '../../../database/PrismaService.js';
import type { Products } from '../../../generated/prisma/client.js';
import {
  OrderStatus,
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import type { CreateOrderItemDto } from '../dto/createOrder.dto.js';
import type { OrderDto } from '../dto/order.dto.js';

type Actor = Awaited<ReturnType<typeof createE2eUser>>;
type ApiOrder = Omit<OrderDto, 'createdAt' | 'updatedAt'> & {
  createdAt: string;
  updatedAt: string;
};

describe('Orders (e2e)', () => {
  const route = '/api/v1/orders';
  let app: INestApplication;
  let prisma: PrismaService;
  let actors: Actor[];
  let productIds: string[];
  let admin: Actor;
  let owner: Actor;
  let other: Actor;
  let productA: Products;
  let productB: Products;

  async function actor(role: UserPermissionPreset) {
    const created = await createE2eUser(app, role);
    actors.push(created);
    return created;
  }

  async function product(
    overrides: Partial<
      Pick<
        Products,
        'name' | 'quantity' | 'priceCents' | 'status' | 'deletedAt'
      >
    > = {},
  ) {
    const created = await prisma.products.create({
      data: {
        name: `e2e-order-product-${randomUUID()}`,
        quantity: 5,
        priceCents: 1250,
        ...overrides,
      },
    });
    productIds.push(created.id);
    return created;
  }

  function defaultItems(): CreateOrderItemDto[] {
    return [
      { productId: productA.id, quantity: 2 },
      { productId: productB.id, quantity: 3 },
    ];
  }

  async function createOrder(
    user = owner,
    items = defaultItems(),
  ): Promise<ApiOrder> {
    const response = await request(app.getHttpServer())
      .post(route)
      .set('Authorization', `Bearer ${user.authToken}`)
      .send({ items })
      .expect(201);
    expect(response.body).toMatchObject({
      checkout: null,
      checkoutError: 'CHECKOUT_UNAVAILABLE',
    });
    const {
      checkout: _checkout,
      checkoutError: _checkoutError,
      ...order
    } = response.body;
    return order as ApiOrder;
  }

  async function expectNoOrder() {
    const userIds = actors.map((user) => user.id);
    expect(
      await prisma.orders.count({ where: { userId: { in: userIds } } }),
    ).toBe(0);
    expect(
      await prisma.productsOrder.count({
        where: { productId: { in: productIds } },
      }),
    ).toBe(0);
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    actors = [];
    productIds = [];
    admin = await actor(UserPermissionPreset.ADMIN);
    owner = await actor(UserPermissionPreset.CLIENT);
    other = await actor(UserPermissionPreset.CLIENT);
    productA = await product();
    productB = await product({ priceCents: 199 });
  });

  afterEach(async () => {
    if (prisma) {
      const userIds = actors.map((user) => user.id);
      await prisma.payment.deleteMany({
        where: { order: { userId: { in: userIds } } },
      });
      await prisma.orders.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.products.deleteMany({ where: { id: { in: productIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires login for creating, listing and reading orders', async () => {
    await request(app.getHttpServer())
      .post(route)
      .send({ items: defaultItems() })
      .expect(401);
    await request(app.getHttpServer()).get(route).expect(401);
    await request(app.getHttpServer()).get(`${route}/missing`).expect(401);
    await expectNoOrder();
  });

  it.each(['CLIENT', 'ADMIN'] as const)(
    'creates a pending order for the logged %s with exact server prices and unchanged stock',
    async (role) => {
      const user = role === 'ADMIN' ? admin : owner;
      const order = await createOrder(user);
      expect(order).toMatchObject({
        id: expect.any(String),
        userId: user.id,
        status: 'PENDING',
        totalPriceCents: 3097,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(order.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            productId: productA.id,
            productName: productA.name,
            quantity: 2,
            unitPriceCents: 1250,
            totalPriceCents: 2500,
          }),
          expect.objectContaining({
            productId: productB.id,
            productName: productB.name,
            quantity: 3,
            unitPriceCents: 199,
            totalPriceCents: 597,
          }),
        ]),
      );
      expect(order.items).toHaveLength(2);
      const stored = await prisma.orders.findUniqueOrThrow({
        where: { id: order.id },
        include: { productsOrder: true },
      });
      expect(stored).toMatchObject({
        userId: user.id,
        status: 'PENDING',
        totalPriceCents: 3097,
      });
      expect(stored.productsOrder).toHaveLength(2);
      expect(
        (
          await prisma.products.findUniqueOrThrow({
            where: { id: productA.id },
          })
        ).quantity,
      ).toBe(5);
      expect(
        (
          await prisma.products.findUniqueOrThrow({
            where: { id: productB.id },
          })
        ).quantity,
      ).toBe(5);
    },
  );

  it.each([
    null,
    {},
    { items: null },
    { items: [] },
    { items: {} },
    { items: [null] },
    { items: [{}] },
    { items: [{ productId: '', quantity: 1 }] },
    { items: [{ productId: 123, quantity: 1 }] },
    { items: [{ productId: 'product', quantity: 0 }] },
    { items: [{ productId: 'product', quantity: -1 }] },
    { items: [{ productId: 'product', quantity: 0.5 }] },
    { items: [{ productId: 'product', quantity: '1' }] },
    { items: [{ productId: 'product', quantity: null }] },
  ])(
    'rejects invalid order payloads without persisting data: %j',
    async (payload) => {
      await request(app.getHttpServer())
        .post(route)
        .set('Authorization', `Bearer ${owner.authToken}`)
        .set('Content-Type', 'application/json')
        .send(payload ?? 'null')
        .expect(400);
      await expectNoOrder();
    },
  );

  it.each([{ totalPriceCents: 1 }, { userId: 'injected' }, { status: 'PAID' }])(
    'rejects client-controlled order fields: %j',
    async (extra) => {
      await request(app.getHttpServer())
        .post(route)
        .set('Authorization', `Bearer ${owner.authToken}`)
        .send({ items: defaultItems(), ...extra })
        .expect(400);
      await expectNoOrder();
    },
  );

  it('rejects supplied item prices', async () => {
    await request(app.getHttpServer())
      .post(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send({
        items: [{ productId: productA.id, quantity: 1, unitPriceCents: 1 }],
      })
      .expect(400);
    await expectNoOrder();
  });

  it('rejects repeated products rather than accepting or consolidating them', async () => {
    await request(app.getHttpServer())
      .post(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send({
        items: [
          { productId: productA.id, quantity: 1 },
          { productId: productA.id, quantity: 1 },
        ],
      })
      .expect(400);
    await expectNoOrder();
  });

  it.each(['missing', 'deleted'] as const)(
    'rejects a %s product without a partial order',
    async (state) => {
      if (state === 'deleted') {
        await prisma.products.update({
          where: { id: productB.id },
          data: { deletedAt: new Date() },
        });
      }
      const items = [
        { productId: productA.id, quantity: 1 },
        {
          productId: state === 'missing' ? randomUUID() : productB.id,
          quantity: 1,
        },
      ];
      await request(app.getHttpServer())
        .post(route)
        .set('Authorization', `Bearer ${owner.authToken}`)
        .send({ items })
        .expect(404);
      await expectNoOrder();
      expect(
        (
          await prisma.products.findUniqueOrThrow({
            where: { id: productA.id },
          })
        ).quantity,
      ).toBe(5);
    },
  );

  it.each([
    { status: Status.INACTIVE },
    { priceCents: 0 },
    { priceCents: -1 },
    { quantity: 2 },
  ])(
    'rejects unavailable or insufficient catalog state atomically: %j',
    async (changes) => {
      await prisma.products.update({
        where: { id: productB.id },
        data: changes,
      });
      await request(app.getHttpServer())
        .post(route)
        .set('Authorization', `Bearer ${owner.authToken}`)
        .send({ items: defaultItems() })
        .expect(409);
      await expectNoOrder();
      expect(
        (
          await prisma.products.findUniqueOrThrow({
            where: { id: productA.id },
          })
        ).quantity,
      ).toBe(5);
    },
  );

  it('keeps historical names and prices while a subsequent order uses the updated catalog', async () => {
    const original = await createOrder();
    await request(app.getHttpServer())
      .put(`/api/v1/products/${productA.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send({ name: 'Updated name', priceCents: 2500 })
      .expect(200);
    const response = await request(app.getHttpServer())
      .get(`${route}/${original.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    expect(response.body).toEqual(original);
    const next = await createOrder();
    expect(next.totalPriceCents).toBe(5597);
    expect(next.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: productA.id,
          productName: 'Updated name',
          unitPriceCents: 2500,
        }),
      ]),
    );
  });

  it('allows simultaneous pending orders without reserving or decrementing stock', async () => {
    const items = [{ productId: productA.id, quantity: 5 }];
    const [first, second] = await Promise.all([
      createOrder(owner, items),
      createOrder(other, items),
    ]);
    expect(first.id).not.toBe(second.id);
    expect(first.userId).toBe(owner.id);
    expect(second.userId).toBe(other.id);
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: productA.id } }))
        .quantity,
    ).toBe(5);
  });

  it('isolates client reads while admins can read orders from both clients', async () => {
    const first = await createOrder(owner);
    const second = await createOrder(other);
    await request(app.getHttpServer())
      .get(`${route}/${first.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`${route}/${second.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`${route}/${first.id}`)
      .set('Authorization', `Bearer ${other.authToken}`)
      .expect(403);
    for (const order of [first, second]) {
      await request(app.getHttpServer())
        .get(`${route}/${order.id}`)
        .set('Authorization', `Bearer ${admin.authToken}`)
        .expect(200);
    }
    await request(app.getHttpServer())
      .get(`${route}/${randomUUID()}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(404);
  });

  it('scopes client list records and totals, including explicit user filters', async () => {
    const own = await createOrder(owner);
    await createOrder(other);
    const response = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    expect(response.body.data).toEqual([own]);
    expect(response.body.meta.total).toBe(1);
    const explicit = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .query({ userId: owner.id })
      .expect(200);
    expect(explicit.body.data).toEqual([own]);
    await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .query({ userId: other.id })
      .expect(403);
  });

  it('paginates admin history and filters by user and status', async () => {
    const first = await createOrder(owner);
    const second = await createOrder(owner);
    const foreign = await createOrder(other);
    await createOrder(admin);
    const pageOne = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ userId: owner.id, page: 1, perPage: 1, status: 'PENDING' })
      .expect(200);
    expect(pageOne.body.data.map((order: { id: string }) => order.id)).toEqual([
      second.id,
    ]);
    expect(pageOne.body.meta).toEqual({
      total: 2,
      lastPage: 2,
      currentPage: 1,
      perPage: 1,
      prev: null,
      next: 2,
    });
    const pageTwo = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ userId: owner.id, page: 2, perPage: 1 })
      .expect(200);
    expect(pageTwo.body.data.map((order: { id: string }) => order.id)).toEqual([
      first.id,
    ]);
    expect(pageTwo.body.meta).toMatchObject({ prev: 1, next: null });
    const all = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ perPage: 100 })
      .expect(200);
    expect(all.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id }),
        expect.objectContaining({ id: foreign.id }),
      ]),
    );
    await prisma.orders.update({
      where: { id: first.id },
      data: { status: OrderStatus.CANCELED },
    });
    const filtered = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ userId: owner.id, status: 'CANCELED' })
      .expect(200);
    expect(filtered.body.data.map((order: { id: string }) => order.id)).toEqual(
      [first.id],
    );
    expect(filtered.body.meta.total).toBe(1);
    const empty = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .query({ userId: owner.id, status: 'PAID' })
      .expect(200);
    expect(empty.body.data).toEqual([]);
    expect(empty.body.meta.total).toBe(0);
  });

  it.each([
    { page: 0 },
    { page: 'invalid' },
    { perPage: 0 },
    { perPage: 101 },
    { status: 'OTHER' },
    { userId: '' },
    { extra: true },
  ])('rejects invalid query parameters: %j', async (query) => {
    await request(app.getHttpServer())
      .get(route)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .query(query)
      .expect(400);
  });

  it('prevents deleting referenced products but preserves deletion of unreferenced products', async () => {
    const order = await createOrder(owner, [
      { productId: productA.id, quantity: 1 },
    ]);
    const response = await request(app.getHttpServer())
      .delete(`/api/v1/products/${productA.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(409);
    expect(response.body.message).toBe(
      'Cannot delete a product referenced by an order',
    );
    expect(
      await prisma.products.findUnique({ where: { id: productA.id } }),
    ).not.toBeNull();
    expect(
      await prisma.orders.findUnique({ where: { id: order.id } }),
    ).not.toBeNull();
    await request(app.getHttpServer())
      .delete(`/api/v1/products/${productB.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(200);
    expect(
      await prisma.products.findUnique({ where: { id: productB.id } }),
    ).toBeNull();
  });

  it('enforces unique products per order at the database boundary', async () => {
    const order = await createOrder(owner, [
      { productId: productA.id, quantity: 1 },
    ]);
    await expect(
      prisma.productsOrder.create({
        data: {
          orderId: order.id,
          productId: productA.id,
          productName: productA.name,
          quantity: 1,
          unitPriceCents: 1250,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(
      await prisma.productsOrder.count({ where: { orderId: order.id } }),
    ).toBe(1);
  });

  it('preserves order history when its owner is soft deleted', async () => {
    const order = await createOrder();
    await request(app.getHttpServer())
      .delete(`/api/v1/user/${owner.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(200);
    const response = await request(app.getHttpServer())
      .get(`${route}/${order.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(200);
    expect(response.body).toEqual(order);
    expect(response.body).not.toHaveProperty('user');
    await request(app.getHttpServer())
      .get(`${route}/${order.id}`)
      .set('Authorization', `Bearer ${owner.authToken}`)
      .expect(401);
  });

  it('does not expose order editing, cancellation or deletion endpoints', async () => {
    const order = await createOrder();
    await request(app.getHttpServer())
      .put(`${route}/${order.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .send({ status: 'PAID' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`${route}/${order.id}`)
      .set('Authorization', `Bearer ${admin.authToken}`)
      .expect(404);
    expect(
      (await prisma.orders.findUniqueOrThrow({ where: { id: order.id } }))
        .status,
    ).toBe('PENDING');
  });
});
