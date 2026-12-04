import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../app.module.js';
import { createValidationPipe } from '../../../config/validation.js';
import { PrismaService } from '../../../database/PrismaService.js';
import { Status } from '../../../generated/prisma/enums.js';
import { ProductFactory } from '../products.factory.js';
import { CreateProductUseCase } from '../use-cases/createProduct.usecase.js';
import { UpdateProductByIdUseCase } from '../use-cases/updateProductById.usecase.js';

describe('Products module', () => {
  const route = '/api/v1/products';
  const data = ProductFactory.build();
  const product = {
    ...data,
    id: 'product-id',
    status: Status.ACTIVE,
    createdAt: new Date('2026-12-04T12:00:00Z'),
    updatedAt: new Date('2026-12-04T12:00:00Z'),
    deletedAt: null,
  };
  const products = {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ products })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    products.create.mockResolvedValue(product);
    products.findUnique.mockResolvedValue(product);
    products.findMany.mockResolvedValue([product]);
    products.update.mockResolvedValue(product);
    products.delete.mockResolvedValue(product);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a product with the minimum valid price and quantity', async () => {
    const payload = ProductFactory.build({ priceCents: 1, quantity: 1 });
    products.create.mockResolvedValue({ ...product, ...payload });

    const response = await request(app.getHttpServer())
      .post(route)
      .send(payload)
      .expect(201);

    expect(response.body).toMatchObject({ id: product.id, ...payload });
    expect(products.create).toHaveBeenCalledWith({ data: payload });
  });

  it.each([0, -1, 0.5, null, '100'])(
    'rejects invalid price %j on creation',
    async (priceCents) => {
      await request(app.getHttpServer())
        .post(route)
        .send({ ...data, priceCents })
        .expect(400);

      expect(products.create).not.toHaveBeenCalled();
    },
  );

  it.each([0, -1, 0.5, null, '1'])(
    'rejects invalid initial quantity %j',
    async (quantity) => {
      await request(app.getHttpServer())
        .post(route)
        .send({ ...data, quantity })
        .expect(400);

      expect(products.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    {},
    { name: 'Produto', priceCents: 100 },
    { name: 'Produto', quantity: 1 },
    { ...data, name: '' },
    { ...data, status: 'INVALID' },
    { ...data, status: null },
    { ...data, extra: true },
  ])('rejects invalid creation payloads: %j', async (payload) => {
    await request(app.getHttpServer()).post(route).send(payload).expect(400);
    expect(products.create).not.toHaveBeenCalled();
  });

  it.each([0, -1, 0.5, null, '100'])(
    'rejects invalid price %j on update',
    async (priceCents) => {
      await request(app.getHttpServer())
        .put(`${route}/${product.id}`)
        .send({ priceCents })
        .expect(400);

      expect(products.update).not.toHaveBeenCalled();
    },
  );

  it('allows zero stock on update without requiring the price again', async () => {
    products.update.mockResolvedValue({ ...product, quantity: 0 });

    const response = await request(app.getHttpServer())
      .put(`${route}/${product.id}`)
      .send({ quantity: 0 })
      .expect(200);

    expect(response.body).toMatchObject({
      quantity: 0,
      priceCents: data.priceCents,
    });
    expect(products.update).toHaveBeenCalledWith({
      where: { id: product.id },
      data: { quantity: 0 },
    });
  });

  it.each([
    { priceCents: 1 },
    { name: 'Novo nome' },
    { status: Status.INACTIVE },
  ])('allows partial updates: %j', async (payload) => {
    await request(app.getHttpServer())
      .put(`${route}/${product.id}`)
      .send(payload)
      .expect(200);

    expect(products.update).toHaveBeenCalledWith({
      where: { id: product.id },
      data: payload,
    });
  });

  it.each([
    { quantity: -1 },
    { quantity: 0.5 },
    { quantity: null },
    { name: null },
    { status: null },
  ])('rejects invalid partial updates: %j', async (payload) => {
    await request(app.getHttpServer())
      .put(`${route}/${product.id}`)
      .send(payload)
      .expect(400);

    expect(products.update).not.toHaveBeenCalled();
  });

  it('gets a product by id', async () => {
    const response = await request(app.getHttpServer())
      .get(`${route}/${product.id}`)
      .expect(200);

    expect(response.body.id).toBe(product.id);
    expect(products.findUnique).toHaveBeenCalledWith({
      where: { id: product.id },
    });
  });

  it('lists products and applies name and status filters', async () => {
    const response = await request(app.getHttpServer())
      .get(route)
      .query({ search: 'Produto', status: Status.ACTIVE })
      .expect(200);

    expect(response.body).toHaveLength(1);
    expect(products.findMany).toHaveBeenCalledWith({
      where: {
        name: { contains: 'Produto', mode: 'insensitive' },
        status: Status.ACTIVE,
      },
      orderBy: { name: 'asc' },
    });
  });

  it('lists products without filters', async () => {
    await request(app.getHttpServer()).get(route).expect(200);
    expect(products.findMany).toHaveBeenCalled();
  });

  it('rejects an invalid status filter', async () => {
    await request(app.getHttpServer())
      .get(route)
      .query({ status: 'INVALID' })
      .expect(400);

    expect(products.findMany).not.toHaveBeenCalled();
  });

  it('deletes a product', async () => {
    await request(app.getHttpServer())
      .delete(`${route}/${product.id}`)
      .expect(200);

    expect(products.delete).toHaveBeenCalledWith({ where: { id: product.id } });
  });

  it.each(['get', 'put', 'delete'] as const)(
    'returns 404 for an unknown product on %s',
    async (method) => {
      products.findUnique.mockResolvedValue(null);

      const response = await request(app.getHttpServer())
        [method](`${route}/missing`)
        .send(method === 'put' ? { name: 'Produto' } : undefined)
        .expect(404);

      expect(response.body.message).toBe('Product not found');
      expect(products.update).not.toHaveBeenCalled();
      expect(products.delete).not.toHaveBeenCalled();
    },
  );

  it.each([0, -1])(
    'enforces price %j in use cases even without the HTTP pipe',
    async (priceCents) => {
      await expect(
        app.get(CreateProductUseCase).execute({ ...data, priceCents }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        app.get(UpdateProductByIdUseCase).execute(product.id, { priceCents }),
      ).rejects.toMatchObject({ status: 400 });

      expect(products.create).not.toHaveBeenCalled();
      expect(products.update).not.toHaveBeenCalled();
    },
  );

  it.each([0, -1])(
    'enforces initial quantity %j in the use case',
    async (quantity) => {
      await expect(
        app.get(CreateProductUseCase).execute({ ...data, quantity }),
      ).rejects.toMatchObject({ status: 400 });

      expect(products.create).not.toHaveBeenCalled();
    },
  );
});
