import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../../database/PrismaService.js';
import { Status } from '../../../generated/prisma/enums.js';
import type { CreateProductDto } from '../dto/createProduct.dto.js';
import { ProductFactory } from '../products.factory.js';
import { createE2eApp } from '../../../../test/create-e2e-app.js';

describe('Products (e2e)', () => {
  const route = '/api/v1/products';
  let app: INestApplication;
  let prisma: PrismaService;
  let namePrefix: string;

  function makeData(overrides: Partial<CreateProductDto> = {}) {
    return ProductFactory.build({
      ...overrides,
      name: `${namePrefix} ${overrides.name ?? 'Produto'}`,
    });
  }

  async function createProduct(overrides: Partial<CreateProductDto> = {}) {
    const data = makeData(overrides);
    const response = await request(app.getHttpServer())
      .post(route)
      .send(data)
      .expect(201);

    expect(response.body.id).toEqual(expect.any(String));
    return { ...data, id: String(response.body.id) };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    namePrefix = `e2e-products-${randomUUID()}`;
  });

  afterEach(async () => {
    if (prisma && namePrefix) {
      await prisma.products.deleteMany({
        where: { name: { startsWith: namePrefix } },
      });
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates a product with the minimum price and quantity and persists default status', async () => {
    const data = makeData({ priceCents: 1, quantity: 1 });
    const response = await request(app.getHttpServer())
      .post(route)
      .send(data)
      .expect(201);

    expect(response.body).toMatchObject({
      ...data,
      id: expect.any(String),
      status: Status.ACTIVE,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      deletedAt: null,
    });
    const stored = await prisma.products.findUnique({
      where: { id: response.body.id },
    });
    expect(stored).toMatchObject({ ...data, status: Status.ACTIVE });
  });

  it.each([
    ['priceCents', 0],
    ['priceCents', -1],
    ['priceCents', 0.5],
    ['priceCents', null],
    ['priceCents', '100'],
    ['quantity', 0],
    ['quantity', -1],
    ['quantity', 0.5],
    ['quantity', null],
    ['quantity', '1'],
    ['status', 'INVALID'],
    ['extra', true],
  ])(
    'rejects creation with %s=%j without persisting it',
    async (field, value) => {
      await request(app.getHttpServer())
        .post(route)
        .send({ ...makeData(), [field]: value })
        .expect(400);

      expect(
        await prisma.products.count({
          where: { name: { startsWith: namePrefix } },
        }),
      ).toBe(0);
    },
  );

  it('rejects creation without required fields', async () => {
    await request(app.getHttpServer())
      .post(route)
      .send({ name: `${namePrefix} Incompleto` })
      .expect(400);

    expect(
      await prisma.products.count({
        where: { name: { startsWith: namePrefix } },
      }),
    ).toBe(0);
  });

  it('gets a persisted product by id', async () => {
    const product = await createProduct();
    const response = await request(app.getHttpServer())
      .get(`${route}/${product.id}`)
      .expect(200);

    expect(response.body).toMatchObject(product);
  });

  it('lists persisted products without filters', async () => {
    const product = await createProduct();
    const response = await request(app.getHttpServer()).get(route).expect(200);

    expect(response.body).toEqual(
      expect.arrayContaining([expect.objectContaining(product)]),
    );
  });

  it('filters by name ignoring case and by status, returning products in name order', async () => {
    await createProduct({ name: 'zeta', status: Status.INACTIVE });
    const beta = await createProduct({ name: 'beta' });
    const alpha = await createProduct({ name: 'Alpha' });

    const response = await request(app.getHttpServer())
      .get(route)
      .query({ search: namePrefix.toUpperCase(), status: Status.ACTIVE })
      .expect(200);

    expect(response.body).toMatchObject([alpha, beta]);
    expect(response.body).toHaveLength(2);
  });

  it('returns an empty list for a search without matches', async () => {
    const response = await request(app.getHttpServer())
      .get(route)
      .query({ search: namePrefix })
      .expect(200);

    expect(response.body).toEqual([]);
  });

  it('rejects an invalid status filter', async () => {
    await request(app.getHttpServer())
      .get(route)
      .query({ status: 'INVALID' })
      .expect(400);
  });

  it('persists a partial update without changing omitted fields', async () => {
    const product = await createProduct();
    const changes = {
      name: `${namePrefix} Atualizado`,
      priceCents: 1,
      status: Status.INACTIVE,
    };
    const response = await request(app.getHttpServer())
      .put(`${route}/${product.id}`)
      .send(changes)
      .expect(200);

    expect(response.body).toMatchObject({ ...product, ...changes });
    expect(
      await prisma.products.findUnique({ where: { id: product.id } }),
    ).toMatchObject({ ...product, ...changes });
  });

  it('allows and persists zero stock on update', async () => {
    const product = await createProduct();
    const response = await request(app.getHttpServer())
      .put(`${route}/${product.id}`)
      .send({ quantity: 0 })
      .expect(200);

    expect(response.body).toMatchObject({ ...product, quantity: 0 });
    expect(
      await prisma.products.findUnique({ where: { id: product.id } }),
    ).toMatchObject({ ...product, quantity: 0 });
  });

  it.each([
    ['priceCents', 0],
    ['priceCents', -1],
    ['priceCents', 0.5],
    ['priceCents', null],
    ['quantity', -1],
    ['quantity', 0.5],
    ['quantity', null],
    ['name', null],
    ['status', null],
    ['extra', true],
  ])(
    'rejects an update with %s=%j and keeps the stored product',
    async (field, value) => {
      const product = await createProduct();

      await request(app.getHttpServer())
        .put(`${route}/${product.id}`)
        .send({ [field]: value })
        .expect(400);

      expect(
        await prisma.products.findUnique({ where: { id: product.id } }),
      ).toMatchObject(product);
    },
  );

  it('deletes the stored product and returns 404 on subsequent reads', async () => {
    const product = await createProduct();

    await request(app.getHttpServer())
      .delete(`${route}/${product.id}`)
      .expect(200);
    expect(
      await prisma.products.findUnique({ where: { id: product.id } }),
    ).toBeNull();
    await request(app.getHttpServer())
      .get(`${route}/${product.id}`)
      .expect(404);
  });

  it.each(['get', 'put', 'delete'] as const)(
    'returns 404 for an unknown product on %s',
    async (method) => {
      const response = await request(app.getHttpServer())
        [method](`${route}/${randomUUID()}`)
        .send(method === 'put' ? { quantity: 1 } : undefined)
        .expect(404);

      expect(response.body.message).toBe('Product not found');
    },
  );
});
