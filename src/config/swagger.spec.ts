import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from '../app.controller.js';
import { AppService } from '../app.service.js';
import { setupSwagger } from './swagger.js';

describe('Swagger', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    app = module.createNestApplication();
    setupSwagger(app);
    await app.init();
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
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200)
      .expect('Content-Type', /json/);

    expect(response.body).toMatchObject({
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
});
