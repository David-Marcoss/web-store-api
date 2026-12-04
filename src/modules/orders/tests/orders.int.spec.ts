import { UnauthorizedException } from '@nestjs/common';
import { createValidationPipe } from '../../../config/validation.js';
import { PrismaService } from '../../../database/PrismaService.js';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  OrderStatus,
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import { PaymentsService } from '../../payments/payments.service.js';
import { CreateOrderDto } from '../dto/createOrder.dto.js';
import { OrderQueryFiltersDto } from '../dto/orderQueryFilters.dto.js';
import { CreateOrderUseCase } from '../use-cases/createOrder.usecase.js';
import { GetOrderByIdUseCase } from '../use-cases/getOrderById.usecase.js';
import { GetAllOrdersUseCase } from '../use-cases/getAllOrders.usecase.js';

describe('Order use cases', () => {
  const productA = {
    id: 'product-a',
    name: 'Product A',
    priceCents: 1250,
    quantity: 5,
    status: Status.ACTIVE,
    deletedAt: null,
  };
  const productB = {
    ...productA,
    id: 'product-b',
    name: 'Product B',
    priceCents: 199,
  };
  const items = [
    { productId: productA.id, quantity: 2 },
    { productId: productB.id, quantity: 3 },
  ];
  const stored = {
    id: 'order-id',
    userId: 'client-id',
    status: OrderStatus.PENDING,
    totalPriceCents: 3097,
    createdAt: new Date(),
    updatedAt: new Date(),
    productsOrder: [
      {
        id: 'item-a',
        productId: productA.id,
        productName: productA.name,
        unitPriceCents: 1250,
        quantity: 2,
      },
      {
        id: 'item-b',
        productId: productB.id,
        productName: productB.name,
        unitPriceCents: 199,
        quantity: 3,
      },
    ],
  };
  const database = {
    products: { findMany: vi.fn(), update: vi.fn() },
    orders: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  const prisma = database as unknown as PrismaService;
  const payments = { createCheckout: vi.fn() };
  const checkout = {
    paymentId: 'payment-id',
    sessionId: 'session-id',
    url: 'https://checkout.stripe.com/example',
    expiresAt: new Date(),
  };
  let create: CreateOrderUseCase;
  let get: GetOrderByIdUseCase;
  let list: GetAllOrdersUseCase;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(RequestContext, 'user', 'get').mockReturnValue({
      userId: 'client-id',
      userPermissionPreset: UserPermissionPreset.CLIENT,
    });
    database.products.findMany.mockResolvedValue([productA, productB]);
    database.orders.create.mockResolvedValue(stored);
    database.orders.findUnique.mockResolvedValue(stored);
    database.orders.findMany.mockResolvedValue([stored]);
    database.orders.count.mockResolvedValue(1);
    payments.createCheckout.mockResolvedValue(checkout);
    database.$transaction.mockImplementation(
      (
        operation:
          ((tx: typeof database) => Promise<unknown>) | Promise<unknown>[],
      ) =>
        typeof operation === 'function'
          ? operation(database)
          : Promise.all(operation),
    );
    create = new CreateOrderUseCase(
      prisma,
      payments as unknown as PaymentsService,
    );
    get = new GetOrderByIdUseCase(prisma);
    list = new GetAllOrdersUseCase(prisma);
  });

  afterEach(() => vi.restoreAllMocks());

  it('records server prices and the authenticated owner without changing stock', async () => {
    const response = await create.execute({
      items,
      userId: 'injected',
      totalPriceCents: 1,
      status: 'PAID',
    } as CreateOrderDto);
    expect(database.orders.create).toHaveBeenCalledWith({
      data: {
        userId: 'client-id',
        status: 'PENDING',
        totalPriceCents: 3097,
        productsOrder: {
          create: [
            {
              productId: productA.id,
              productName: productA.name,
              unitPriceCents: 1250,
              quantity: 2,
            },
            {
              productId: productB.id,
              productName: productB.name,
              unitPriceCents: 199,
              quantity: 3,
            },
          ],
        },
      },
      include: { productsOrder: true },
    });
    expect(response.items.map((item) => item.totalPriceCents)).toEqual([
      2500, 597,
    ]);
    expect(response).not.toHaveProperty('productsOrder');
    expect(database.products.update).not.toHaveBeenCalled();
  });

  it('generates checkout only after the order transaction commits', async () => {
    let committed = false;
    database.$transaction.mockImplementation(
      async (operation: (tx: typeof database) => Promise<unknown>) => {
        const result = await operation(database);
        committed = true;
        return result;
      },
    );
    payments.createCheckout.mockImplementation(async () => {
      expect(committed).toBe(true);
      return checkout;
    });

    const response = await create.execute({ items });

    expect(payments.createCheckout).toHaveBeenCalledExactlyOnceWith(stored.id);
    expect(response).toMatchObject({
      id: stored.id,
      checkout,
      checkoutError: null,
    });
  });

  it('returns the saved pending order when checkout fails', async () => {
    payments.createCheckout.mockRejectedValue(new Error('Stripe unavailable'));

    const response = await create.execute({ items });

    expect(database.orders.create).toHaveBeenCalledTimes(1);
    expect(payments.createCheckout).toHaveBeenCalledExactlyOnceWith(stored.id);
    expect(response).toMatchObject({
      id: stored.id,
      status: 'PENDING',
      totalPriceCents: 3097,
      checkout: null,
      checkoutError: 'CHECKOUT_UNAVAILABLE',
    });
  });

  it.each([
    [],
    null,
    undefined,
    [
      { productId: 'product-a', quantity: 1 },
      { productId: 'product-a', quantity: 2 },
    ],
  ])(
    'rejects invalid items before opening a transaction: %j',
    async (invalidItems) => {
      await expect(
        create.execute({ items: invalidItems } as CreateOrderDto),
      ).rejects.toMatchObject({ status: 400 });
      expect(database.$transaction).not.toHaveBeenCalled();
      expect(database.orders.create).not.toHaveBeenCalled();
      expect(payments.createCheckout).not.toHaveBeenCalled();
    },
  );

  it('rejects an unavailable product without saving any part of the order', async () => {
    database.products.findMany.mockResolvedValue([productA]);
    await expect(create.execute({ items })).rejects.toMatchObject({
      status: 404,
    });
    expect(database.orders.create).not.toHaveBeenCalled();
  });

  it.each([
    { ...productB, status: Status.INACTIVE },
    { ...productB, priceCents: 0 },
    { ...productB, priceCents: -1 },
    { ...productB, quantity: 2 },
  ])(
    'rejects invalid catalog state or insufficient stock without a partial order',
    async (invalidProduct) => {
      database.products.findMany.mockResolvedValue([productA, invalidProduct]);
      await expect(create.execute({ items })).rejects.toMatchObject({
        status: 409,
      });
      expect(database.orders.create).not.toHaveBeenCalled();
    },
  );

  it('accepts large positive integer quantities in DTO validation', async () => {
    const quantity = 2 ** 31;
    const result = await createValidationPipe().transform(
      { items: [{ productId: productA.id, quantity }] },
      { type: 'body', metatype: CreateOrderDto },
    );
    expect(result.items[0].quantity).toBe(quantity);
  });

  it('maps a disappearing relation during persistence to a conflict', async () => {
    database.orders.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key', {
        code: 'P2003',
        clientVersion: '7.10.1',
      }),
    );
    await expect(create.execute({ items })).rejects.toMatchObject({
      status: 409,
    });
  });

  it.each([0, -1, 1.5, 2 ** 31, Number.MAX_SAFE_INTEGER + 1])(
    'rejects unsupported quantity %s in the use case',
    async (quantity) => {
      await expect(
        create.execute({ items: [{ productId: productA.id, quantity }] }),
      ).rejects.toMatchObject({ status: 400 });
      expect(database.orders.create).not.toHaveBeenCalled();
    },
  );

  it('rejects an order total that overflows the database integer', async () => {
    database.products.findMany.mockResolvedValue([
      { ...productA, priceCents: 2147483647 },
    ]);
    await expect(
      create.execute({ items: [{ productId: productA.id, quantity: 2 }] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(database.orders.create).not.toHaveBeenCalled();
  });

  it('preserves unexpected persistence errors', async () => {
    const error = new Error('Database unavailable');
    database.orders.create.mockRejectedValue(error);
    await expect(create.execute({ items })).rejects.toBe(error);
    expect(payments.createCheckout).not.toHaveBeenCalled();
  });

  it('rejects reading an order owned by another client', async () => {
    database.orders.findUnique.mockResolvedValue({
      ...stored,
      userId: 'other-client',
    });
    await expect(get.execute(stored.id)).rejects.toMatchObject({ status: 403 });
  });

  it('returns 404 for an unknown order', async () => {
    database.orders.findUnique.mockResolvedValue(null);
    await expect(get.execute('missing')).rejects.toMatchObject({ status: 404 });
  });

  it('scopes both list records and counts to the current client', async () => {
    const response = await list.execute(new OrderQueryFiltersDto());
    expect(database.orders.count).toHaveBeenCalledWith({
      where: { userId: 'client-id', status: undefined },
    });
    expect(database.orders.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'client-id', status: undefined },
        skip: 0,
        take: 10,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(response.meta.total).toBe(1);
  });

  it('blocks a client filtering another user before querying orders', async () => {
    await expect(
      list.execute(
        Object.assign(new OrderQueryFiltersDto(), { userId: 'other-client' }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(database.$transaction).not.toHaveBeenCalled();
  });

  it('allows an admin to read and filter another user orders', async () => {
    vi.spyOn(RequestContext, 'user', 'get').mockReturnValue({
      userId: 'admin-id',
      userPermissionPreset: UserPermissionPreset.ADMIN,
    });
    await expect(get.execute(stored.id)).resolves.toMatchObject({
      userId: 'client-id',
    });
    await list.execute(
      Object.assign(new OrderQueryFiltersDto(), {
        userId: 'client-id',
        status: OrderStatus.PENDING,
      }),
    );
    expect(database.orders.count).toHaveBeenCalledWith({
      where: { userId: 'client-id', status: 'PENDING' },
    });
  });

  it('requires authentication even when the use cases are called directly', async () => {
    vi.restoreAllMocks();
    await expect(create.execute({ items })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(get.execute(stored.id)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      list.execute(new OrderQueryFiltersDto()),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(database.$transaction).not.toHaveBeenCalled();
    expect(database.orders.findUnique).not.toHaveBeenCalled();
  });
});
