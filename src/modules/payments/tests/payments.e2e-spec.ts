import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import Stripe from 'stripe';
import { createE2eApp } from '../../../../test/create-e2e-app.js';
import { createE2eUser } from '../../../../test/create-e2e-user.js';
import { PrismaService } from '../../../database/PrismaService.js';
import {
  OrderStatus,
  PaymentStatus,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { StripeWebhookUseCase } from '../use-cases/stripeWebhook.usecase.js';

type Actor = Awaited<ReturnType<typeof createE2eUser>>;
const webhookSecret = 'whsec_payments_e2e_only';

describe('Payments (PostgreSQL and signed HTTP webhooks)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: Actor;
  let actors: Actor[];
  let product: { id: string; priceCents: number; quantity: number };
  let productIds: string[];
  let eventIds: string[];
  const client = new Stripe('sk_test_local_mock_only');
  const sessions = new Map<string, Stripe.Checkout.Session>();
  const keys = new Map<string, string>();

  const defaultCreate = async (
    params: Stripe.Checkout.SessionCreateParams = {},
    options?: Stripe.RequestOptions,
  ): Promise<Stripe.Response<Stripe.Checkout.Session>> => {
    const previous = keys.get(options?.idempotencyKey ?? '');
    if (previous)
      return structuredClone(
        sessions.get(previous)!,
      ) as Stripe.Response<Stripe.Checkout.Session>;
    const id = `cs_test_${randomUUID()}`;
    const items = params.line_items ?? [];
    const session = {
      id,
      object: 'checkout.session',
      mode: params.mode,
      status: 'open',
      payment_status: 'unpaid',
      currency: 'brl',
      amount_total: items.reduce(
        (sum, item) =>
          sum + (item.quantity ?? 0) * (item.price_data?.unit_amount ?? 0),
        0,
      ),
      client_reference_id: params.client_reference_id,
      metadata: params.metadata,
      expires_at: params.expires_at,
      created: Math.floor(Date.now() / 1000),
      url: `https://checkout.stripe.com/c/pay/${id}`,
    } as Stripe.Checkout.Session;
    sessions.set(id, session);
    keys.set(options?.idempotencyKey ?? '', id);
    return structuredClone(session) as Stripe.Response<Stripe.Checkout.Session>;
  };
  const create = vi.spyOn(client.checkout.sessions, 'create');
  const retrieve = vi.spyOn(client.checkout.sessions, 'retrieve');
  const list = vi.spyOn(client.checkout.sessions, 'list');

  function checkout(orderId: string, actor = owner) {
    return request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/checkout`)
      .set('Authorization', `Bearer ${actor.authToken}`);
  }

  async function pendingOrder() {
    return prisma.orders.create({
      data: {
        userId: owner.id,
        totalPriceCents: product.priceCents * 2,
        productsOrder: {
          create: {
            productId: product.id,
            productName: 'Recorded product',
            unitPriceCents: product.priceCents,
            quantity: 2,
          },
        },
      },
    });
  }

  async function createOrder(items = [{ productId: product.id, quantity: 2 }]) {
    return request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${owner.authToken}`)
      .send({ items })
      .expect(201);
  }

  function event(
    session: Stripe.Checkout.Session,
    type = 'checkout.session.completed',
    id = `evt_${randomUUID()}`,
  ) {
    eventIds.push(id);
    return JSON.stringify({
      id,
      object: 'event',
      type,
      data: { object: session },
    });
  }

  function deliver(payload: string, signedPayload = payload) {
    const signature = client.webhooks.generateTestHeaderString({
      payload: signedPayload,
      secret: webhookSecret,
    });
    return request(app.getHttpServer())
      .post('/api/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload);
  }

  function complete(id: string) {
    const session = {
      ...sessions.get(id)!,
      status: 'complete',
      payment_status: 'paid',
      url: null,
    } as Stripe.Checkout.Session;
    sessions.set(id, session);
    return session;
  }

  beforeAll(async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', webhookSecret);
    vi.stubEnv(
      'STRIPE_SUCCESS_URL',
      'http://localhost:5173/success?session_id={CHECKOUT_SESSION_ID}',
    );
    vi.stubEnv('STRIPE_CANCEL_URL', 'http://localhost:5173/cancel');
    app = await createE2eApp(client);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    sessions.clear();
    keys.clear();
    eventIds = [];
    productIds = [];
    create.mockReset().mockImplementation(defaultCreate);
    retrieve
      .mockReset()
      .mockImplementation(
        async (id) =>
          structuredClone(
            sessions.get(id)!,
          ) as Stripe.Response<Stripe.Checkout.Session>,
      );
    list.mockReset().mockImplementation(
      () =>
        ({
          async *[Symbol.asyncIterator]() {
            for (const session of sessions.values())
              yield structuredClone(session);
          },
        }) as unknown as Stripe.ApiListPromise<Stripe.Checkout.Session>,
    );
    owner = await createE2eUser(app, UserPermissionPreset.CLIENT);
    actors = [owner];
    product = await prisma.products.create({
      data: { name: 'Current product', priceCents: 1250, quantity: 10 },
    });
    productIds.push(product.id);
  });

  afterEach(async () => {
    await prisma.stripeWebhookEvent.deleteMany({
      where: { eventId: { in: eventIds } },
    });
    const userIds = actors.map((actor) => actor.id);
    await prisma.payment.deleteMany({
      where: { order: { userId: { in: userIds } } },
    });
    await prisma.orders.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.products.deleteMany({ where: { id: { in: productIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  });

  afterAll(async () => {
    await app?.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('automatically creates card checkout in BRL using only persisted prices', async () => {
    const response = await createOrder();
    expect(response.body).toMatchObject({
      status: 'PENDING',
      totalPriceCents: 2500,
      checkoutError: null,
    });
    expect(response.body.checkout).toMatchObject({
      sessionId: expect.stringMatching(/^cs_test_/),
      url: expect.stringContaining('https://checkout.stripe.com/'),
    });
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: response.body.checkout.paymentId },
    });
    expect(payment).toMatchObject({
      orderId: response.body.id,
      amountCents: 2500,
      currency: 'brl',
      status: 'PENDING',
      sessionId: response.body.checkout.sessionId,
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'payment',
        allowed_payment_method_types: ['card'],
        line_items: [
          {
            quantity: 2,
            price_data: {
              currency: 'brl',
              unit_amount: 1250,
              product_data: { name: 'Current product' },
            },
          },
        ],
      }),
      { idempotencyKey: `payment:${payment.id}` },
    );
    expect(create.mock.calls[0][0]).not.toHaveProperty('customer');
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(10);
  });

  it('reuses active checkout and preserves order prices after catalog changes', async () => {
    const order = await pendingOrder();
    await prisma.products.update({
      where: { id: product.id },
      data: { name: 'Changed', priceCents: 9999 },
    });
    const first = await checkout(order.id).expect(200);
    const second = await checkout(order.id).expect(200);
    expect(second.body).toEqual(first.body);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]?.line_items).toEqual([
      {
        quantity: 2,
        price_data: {
          currency: 'brl',
          unit_amount: 1250,
          product_data: { name: 'Recorded product' },
        },
      },
    ]);
  });

  it('serializes concurrent checkout attempts and creates only one Stripe session', async () => {
    const order = await pendingOrder();
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => checkout(order.id)),
    );
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(
      new Set(responses.map((response) => response.body.sessionId)).size,
    ).toBe(1);
    expect(sessions.size).toBe(1);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(
      1,
    );
    expect(
      new Set(create.mock.calls.map((call) => call[1]?.idempotencyKey)).size,
    ).toBe(1);
  });

  it('keeps the saved order and uncertain attempt pending after a provider failure', async () => {
    create.mockRejectedValue(
      new Stripe.errors.StripeAPIError({
        message: 'Unavailable',
        statusCode: 500,
      }),
    );
    const response = await createOrder();
    expect(response.body).toMatchObject({
      status: 'PENDING',
      checkout: null,
      checkoutError: 'CHECKOUT_UNAVAILABLE',
    });
    const payment = await prisma.payment.findFirstOrThrow({
      where: { orderId: response.body.id },
    });
    expect(payment).toMatchObject({ status: 'PENDING', sessionId: null });
    create.mockImplementation(defaultCreate);
    const retry = await checkout(response.body.id).expect(200);
    expect(retry.body.paymentId).toBe(payment.id);
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  });

  it('saves a pending attempt without Stripe configuration and can resume it later', async () => {
    const successUrl = process.env.STRIPE_SUCCESS_URL!;
    vi.stubEnv('STRIPE_SUCCESS_URL', '');
    const response = await (async () => {
      try {
        return await createOrder();
      } finally {
        vi.stubEnv('STRIPE_SUCCESS_URL', successUrl);
      }
    })();
    expect(response.body).toMatchObject({
      status: 'PENDING',
      checkout: null,
      checkoutError: 'CHECKOUT_UNAVAILABLE',
    });
    const payment = await prisma.payment.findFirstOrThrow({
      where: { orderId: response.body.id },
    });
    expect(payment).toMatchObject({
      status: 'PENDING',
      checkoutParams: null,
      sessionId: null,
    });
    expect(create).not.toHaveBeenCalled();
    const retry = await checkout(response.body.id).expect(200);
    expect(retry.body.paymentId).toBe(payment.id);
  });

  it('keeps an uncertain attempt blocked if reconciliation is unavailable', async () => {
    const order = await pendingOrder();
    create.mockRejectedValue(
      new Stripe.errors.StripeConnectionError({ message: 'Response lost' }),
    );
    list.mockImplementation(
      () =>
        ({
          async *[Symbol.asyncIterator]() {
            yield* [];
            throw new Error('Reconciliation unavailable');
          },
        }) as unknown as Stripe.ApiListPromise<Stripe.Checkout.Session>,
    );
    await checkout(order.id).expect(503);
    await checkout(order.id).expect(503);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(
      1,
    );
    expect(
      (await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } }))
        .status,
    ).toBe('PENDING');
    expect(
      new Set(create.mock.calls.map((call) => call[1]?.idempotencyKey)).size,
    ).toBe(1);
  });

  it('recovers a session created remotely before a timeout', async () => {
    create.mockImplementationOnce(async (params, options) => {
      await defaultCreate(params!, options);
      throw new Stripe.errors.StripeConnectionError({
        message: 'Response lost',
      });
    });
    const response = await createOrder();
    expect(response.body.checkoutError).toBeNull();
    expect(sessions.size).toBe(1);
    expect(list).toHaveBeenCalledTimes(1);
    expect(
      await prisma.payment.count({ where: { orderId: response.body.id } }),
    ).toBe(1);
  });

  it('marks definitive creation failure FAILED and permits a new attempt', async () => {
    const order = await pendingOrder();
    create.mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({
        message: 'Invalid parameter',
        statusCode: 400,
      }),
    );
    await checkout(order.id).expect(503);
    expect(
      await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } }),
    ).toMatchObject({ status: 'FAILED' });
    await checkout(order.id).expect(200);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(
      2,
    );
  });

  it('expires an old session without a webhook and permits a new attempt', async () => {
    const order = await pendingOrder();
    const first = await checkout(order.id).expect(200);
    sessions.set(first.body.sessionId, {
      ...sessions.get(first.body.sessionId)!,
      status: 'expired',
    });
    const second = await checkout(order.id).expect(200);
    expect(second.body.paymentId).not.toBe(first.body.paymentId);
    expect(
      await prisma.payment.findUniqueOrThrow({
        where: { id: first.body.paymentId },
      }),
    ).toMatchObject({ status: 'EXPIRED' });
  });

  it('does not reuse an expired idempotency key when a session ID was never saved', async () => {
    const order = await pendingOrder();
    const old = await prisma.payment.create({
      data: {
        orderId: order.id,
        amountCents: 2500,
        expiresAt: new Date(Date.now() - 1000),
        checkoutParams: { expires_at: Math.floor(Date.now() / 1000) - 1 },
      },
    });
    const response = await checkout(order.id).expect(200);
    expect(response.body.paymentId).not.toBe(old.id);
    expect(create).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
    expect(
      await prisma.payment.findUniqueOrThrow({ where: { id: old.id } }),
    ).toMatchObject({ status: 'EXPIRED' });
  });

  it.each([OrderStatus.PAID, OrderStatus.CANCELED, OrderStatus.REFUNDED])(
    'rejects checkout for %s orders',
    async (status) => {
      const order = await pendingOrder();
      await prisma.orders.update({ where: { id: order.id }, data: { status } });
      await checkout(order.id).expect(409);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('requires login and ownership, while allowing an administrator', async () => {
    const order = await pendingOrder();
    const other = await createE2eUser(app, UserPermissionPreset.CLIENT);
    const admin = await createE2eUser(app, UserPermissionPreset.ADMIN);
    actors.push(other, admin);
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.id}/checkout`)
      .expect(401);
    await checkout(order.id, other).expect(403);
    await checkout('missing').expect(404);
    expect(create).not.toHaveBeenCalled();
    await checkout(order.id, admin).expect(200);
  });

  it('waits for webhook confirmation if checkout is complete', async () => {
    const response = await createOrder();
    complete(response.body.checkout.sessionId);
    await checkout(response.body.id).expect(409);
    expect(create).toHaveBeenCalledTimes(1);
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PENDING');
  });

  it('atomically confirms payment, order and stock once across concurrent duplicate events', async () => {
    const response = await createOrder();
    const session = complete(response.body.checkout.sessionId);
    const payload = event(session);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => deliver(payload)),
    );
    expect(results.map((result) => result.status)).toEqual([
      200, 200, 200, 200,
    ]);
    await deliver(event(session)).expect(200);
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PAID');
    expect(
      await prisma.payment.findUniqueOrThrow({
        where: { sessionId: session.id },
      }),
    ).toMatchObject({ status: 'PAID', paidAt: expect.any(Date) });
    expect(
      await prisma.stripeWebhookEvent.count({
        where: { sessionId: session.id },
      }),
    ).toBe(2);
    await checkout(response.body.id).expect(409);
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(8);
  });

  it('handles a signed webhook arriving before session persistence', async () => {
    create.mockImplementationOnce(async (params, options) => {
      const session = await defaultCreate(params!, options);
      await deliver(event(complete(session.id))).expect(200);
      return session;
    });
    const response = await createOrder();
    const payment = await prisma.payment.findFirstOrThrow({
      where: { orderId: response.body.id },
    });
    expect(payment).toMatchObject({
      status: 'PAID',
      sessionId: expect.any(String),
    });
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PAID');
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(8);
  });

  it('limits stock to zero when availability decreases after order creation', async () => {
    const response = await createOrder();
    await prisma.products.update({
      where: { id: product.id },
      data: { quantity: 1 },
    });
    const payload = event(complete(response.body.checkout.sessionId));

    await deliver(payload).expect(200);
    await deliver(payload).expect(200);

    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(0);
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { id: response.body.checkout.paymentId },
        })
      ).status,
    ).toBe('PAID');
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PAID');
  });

  it.each([
    { quantity: 10, remaining: 6 },
    { quantity: 3, remaining: 0 },
  ])(
    'applies concurrent payments for distinct orders without lost updates or negative stock: %j',
    async ({ quantity, remaining }) => {
      await prisma.products.update({
        where: { id: product.id },
        data: { quantity },
      });
      const first = await createOrder();
      const second = await createOrder();
      const payloads = [first, second].map((response) =>
        event(complete(response.body.checkout.sessionId)),
      );

      const responses = await Promise.all(
        payloads.map((payload) => deliver(payload)),
      );

      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect(
        (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
          .quantity,
      ).toBe(remaining);
      expect(
        await prisma.orders.count({
          where: {
            id: { in: [first.body.id, second.body.id] },
            status: 'PAID',
          },
        }),
      ).toBe(2);
    },
  );

  it('expires via webhook and never downgrades paid records on late events', async () => {
    const response = await createOrder();
    const session = sessions.get(response.body.checkout.sessionId)!;
    await deliver(
      event({ ...session, status: 'expired' }, 'checkout.session.expired'),
    ).expect(200);
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { sessionId: session.id },
        })
      ).status,
    ).toBe('EXPIRED');
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PENDING');
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(10);
    const next = await checkout(response.body.id).expect(200);
    const paid = complete(next.body.sessionId);
    await deliver(event(paid)).expect(200);
    await deliver(
      event(
        { ...paid, status: 'expired', payment_status: 'unpaid' },
        'checkout.session.expired',
      ),
    ).expect(200);
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { sessionId: paid.id },
        })
      ).status,
    ).toBe('PAID');
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PAID');
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(8);
  });

  it.each([
    { amount_total: 1 },
    { currency: 'usd' },
    { client_reference_id: 'another-order' },
    { metadata: { orderId: 'wrong', paymentId: 'wrong' } },
    { id: 'cs_wrong' },
    { payment_status: 'unpaid' },
    { mode: 'subscription' },
  ])('rejects a signed but inconsistent completion: %j', async (change) => {
    const response = await createOrder();
    const session = complete(response.body.checkout.sessionId);
    await deliver(
      event({ ...session, ...change } as Stripe.Checkout.Session),
    ).expect(400);
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { id: response.body.checkout.paymentId },
        })
      ).status,
    ).toBe('PENDING');
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PENDING');
    expect(
      await prisma.stripeWebhookEvent.count({
        where: { eventId: { in: eventIds } },
      }),
    ).toBe(0);
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(10);
  });

  it('rejects approval after order cancellation', async () => {
    const response = await createOrder();
    await prisma.orders.update({
      where: { id: response.body.id },
      data: { status: 'CANCELED' },
    });
    await deliver(event(complete(response.body.checkout.sessionId))).expect(
      400,
    );
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { id: response.body.checkout.paymentId },
        })
      ).status,
    ).toBe('PENDING');
  });

  it('rolls payment back if the order update fails, and accepts redelivery', async () => {
    const additional = await prisma.products.create({
      data: { name: 'Second product', priceCents: 500, quantity: 5 },
    });
    productIds.push(additional.id);
    const response = await createOrder([
      { productId: product.id, quantity: 2 },
      { productId: additional.id, quantity: 3 },
    ]);
    const session = complete(response.body.checkout.sessionId);
    const payload = event(session);
    // Fail after the stock and payment updates to verify rollback of every item.
    const originalTransaction = prisma.$transaction.bind(prisma);
    const transaction = vi
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce((async (
        callback: (tx: PrismaService) => Promise<unknown>,
      ) =>
        originalTransaction(async (tx) => {
          const originalUpdate = tx.orders.update.bind(tx.orders);
          tx.orders.update = (() => {
            throw new Error('Order update failed');
          }) as typeof originalUpdate;
          return callback(tx as PrismaService);
        })) as unknown as typeof prisma.$transaction);
    try {
      await expect(
        app.get(StripeWebhookUseCase).execute(
          Buffer.from(payload),
          client.webhooks.generateTestHeaderString({
            payload,
            secret: webhookSecret,
          }),
        ),
      ).rejects.toThrow('Order update failed');
    } finally {
      transaction.mockRestore();
    }
    expect(
      (
        await prisma.payment.findUniqueOrThrow({
          where: { sessionId: session.id },
        })
      ).status,
    ).toBe('PENDING');
    expect(
      await prisma.stripeWebhookEvent.count({
        where: { eventId: { in: eventIds } },
      }),
    ).toBe(0);
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(10);
    expect(
      (
        await prisma.products.findUniqueOrThrow({
          where: { id: additional.id },
        })
      ).quantity,
    ).toBe(5);
    await deliver(payload).expect(200);
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PAID');
    expect(
      (await prisma.products.findUniqueOrThrow({ where: { id: product.id } }))
        .quantity,
    ).toBe(8);
    expect(
      (
        await prisma.products.findUniqueOrThrow({
          where: { id: additional.id },
        })
      ).quantity,
    ).toBe(2);
  });

  it('enforces one pending and one paid attempt per order in PostgreSQL', async () => {
    const order = await pendingOrder();
    const first = await prisma.payment.create({
      data: { orderId: order.id, amountCents: 2500 },
    });
    await expect(
      prisma.payment.create({ data: { orderId: order.id, amountCents: 2500 } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await prisma.payment.update({
      where: { id: first.id },
      data: { status: PaymentStatus.PAID },
    });
    await expect(
      prisma.payment.create({
        data: {
          orderId: order.id,
          amountCents: 2500,
          status: PaymentStatus.PAID,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects missing, invalid and tampered signatures before processing', async () => {
    const response = await createOrder();
    const payload = event(complete(response.body.checkout.sessionId));
    await request(app.getHttpServer())
      .post('/api/v1/payments/stripe/webhook')
      .send(JSON.parse(payload))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/payments/stripe/webhook')
      .set('Stripe-Signature', 'invalid')
      .send(JSON.parse(payload))
      .expect(400);
    await deliver(payload.replace('2500', '2501'), payload).expect(400);
    expect(
      (
        await prisma.orders.findUniqueOrThrow({
          where: { id: response.body.id },
        })
      ).status,
    ).toBe('PENDING');
  });

  it('ignores signed unrelated sessions and unsupported event types', async () => {
    const unrelated = {
      id: 'cs_unrelated',
      metadata: {},
    } as Stripe.Checkout.Session;
    await deliver(event(unrelated)).expect(200);
    await deliver(event(unrelated, 'payment_intent.succeeded')).expect(200);
    expect(
      await prisma.stripeWebhookEvent.count({
        where: { eventId: { in: eventIds } },
      }),
    ).toBe(0);
  });
});
