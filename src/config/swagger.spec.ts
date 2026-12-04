import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../database/PrismaService.js';
import { STRIPE_CLIENT } from '../modules/payments/stripe.provider.js';
import { setupSwagger } from './swagger.js';

describe('Swagger', () => {
  let app: INestApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(STRIPE_CLIENT)
      .useValue(null)
      .compile();

    app = module.createNestApplication();
    setupSwagger(app);
    await app.init();
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200)
      .expect('Content-Type', /json/);
    document = response.body;
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the Swagger UI', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs/')
      .expect(200)
      .expect('Content-Type', /html/);

    expect(response.text).toContain('swagger-ui');
    expect(response.text).toContain('Web Store API - Swagger');
  });

  it('serves the OpenAPI document with the existing route', async () => {
    expect(document).toMatchObject({
      components: {
        securitySchemes: {
          bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
      info: { title: 'Web Store API', version: '0.0.1' },
      paths: {
        '/': {
          get: {
            tags: ['App'],
            responses: {
              '200': {
                content: {
                  'application/json': {
                    schema: { type: 'string', example: 'Hello World!' },
                  },
                },
              },
            },
          },
        },
      },
    });
  });

  it('documents every application route, including the registration alias', () => {
    const routes = Object.entries(document.paths).flatMap(([path, item]) =>
      ['get', 'post', 'put', 'delete'].flatMap((method) =>
        item[method] ? [`${method.toUpperCase()} ${path}`] : [],
      ),
    );
    expect(routes.sort()).toEqual(
      [
        'GET /',
        'POST /api/v1/auth',
        'POST /api/v1/user',
        'POST /api/v1/user/client',
        'GET /api/v1/user',
        'GET /api/v1/user/clients',
        'GET /api/v1/user/{id}',
        'PUT /api/v1/user/{id}',
        'DELETE /api/v1/user/{id}',
        'PUT /api/v1/user/reset-password/{id}',
        'GET /api/v1/products',
        'POST /api/v1/products',
        'GET /api/v1/products/{id}',
        'PUT /api/v1/products/{id}',
        'DELETE /api/v1/products/{id}',
        'GET /api/v1/orders',
        'POST /api/v1/orders',
        'GET /api/v1/orders/{id}',
        'POST /api/v1/orders/{id}/checkout',
        'POST /api/v1/payments/stripe/webhook',
      ].sort(),
    );
  });

  it('documents authentication errors on protected operations only', () => {
    const protectedOperations = [
      document.paths['/api/v1/products'].post!,
      document.paths['/api/v1/products/{id}'].put!,
      document.paths['/api/v1/products/{id}'].delete!,
      document.paths['/api/v1/user'].get!,
      document.paths['/api/v1/user/clients'].get!,
      document.paths['/api/v1/user/{id}'].get!,
      document.paths['/api/v1/user/{id}'].put!,
      document.paths['/api/v1/user/{id}'].delete!,
      document.paths['/api/v1/user/reset-password/{id}'].put!,
      document.paths['/api/v1/orders'].get!,
      document.paths['/api/v1/orders'].post!,
      document.paths['/api/v1/orders/{id}'].get!,
      document.paths['/api/v1/orders/{id}/checkout'].post!,
    ];
    for (const operation of protectedOperations) {
      expect(operation.security).toEqual([{ bearer: [] }]);
      expect(operation.responses).toHaveProperty('401');
    }

    for (const operation of [
      document.paths['/'].get!,
      document.paths['/api/v1/auth'].post!,
      document.paths['/api/v1/user'].post!,
      document.paths['/api/v1/user/client'].post!,
      document.paths['/api/v1/products'].get!,
      document.paths['/api/v1/products/{id}'].get!,
      document.paths['/api/v1/payments/stripe/webhook'].post!,
    ]) {
      expect(operation.security ?? []).toEqual([]);
    }
  });

  it('exposes validation and authorization failures for users and products', () => {
    const clients = document.paths['/api/v1/user/clients'].get!;
    expect(clients.responses).toHaveProperty('400');
    expect(clients.responses).toHaveProperty('403');
    const updateUser = document.paths['/api/v1/user/{id}'].put!;
    expect(updateUser.responses).toHaveProperty('400');
    expect(updateUser.responses).toHaveProperty('409');
    expect(document.paths['/api/v1/products'].get!.responses).toHaveProperty(
      '400',
    );
    for (const operation of [
      document.paths['/api/v1/products'].post!,
      document.paths['/api/v1/products/{id}'].put!,
      document.paths['/api/v1/products/{id}'].delete!,
    ]) {
      expect(operation.responses).toHaveProperty('403');
    }
    expect(document.components?.schemas?.ResetUserPasswordDto).toMatchObject({
      properties: { newPassword: { type: 'string', minLength: 6 } },
      required: ['newPassword'],
    });
  });

  it('documents the signed webhook body and acknowledgement without JWT', () => {
    const operation = document.paths['/api/v1/payments/stripe/webhook'].post!;
    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Stripe-Signature',
          in: 'header',
          required: true,
        }),
      ]),
    );
    expect(operation.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': {
          schema: { type: 'object', required: ['id', 'type', 'data'] },
        },
      },
    });
    expect(operation.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            properties: { received: { type: 'boolean', example: true } },
          },
        },
      },
    });
    expect(operation.responses).toHaveProperty('500');
    expect(operation.responses).toHaveProperty('503');
  });

  it('describes checkout failure as part of a successfully saved order', () => {
    expect(
      document.paths['/api/v1/orders'].post!.responses['201'],
    ).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/CreatedOrderDto' },
        },
      },
    });
    expect(document.components?.schemas?.CreatedOrderDto).toMatchObject({
      properties: {
        checkout: { nullable: true },
        checkoutError: {
          type: 'string',
          nullable: true,
          enum: ['CHECKOUT_UNAVAILABLE'],
        },
      },
    });
    expect(document.components?.schemas?.CheckoutDto).toMatchObject({
      required: ['paymentId', 'sessionId', 'url', 'expiresAt'],
      properties: { expiresAt: { type: 'string', format: 'date-time' } },
    });
  });
});
