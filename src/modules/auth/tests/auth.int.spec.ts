import { Controller, Get, type INestApplication, Req } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { hash } from 'bcrypt';
import type { Request } from 'express';
import request from 'supertest';
import { AppModule } from '../../../app.module.js';
import { createValidationPipe } from '../../../config/validation.js';
import { PrismaService } from '../../../database/PrismaService.js';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { isAdmin } from '../decorators/isAdmin.decorator.js';
import { isPublic } from '../decorators/isPublic.decorator.js';
import type { RequestUserDto } from '../dto/requestUser.dto.js';

@Controller('access-test')
class AccessController {
  @isPublic()
  @Get('public')
  publicRoute() {
    return { public: true };
  }

  @Get('private')
  privateRoute(@Req() req: Request & { user: RequestUserDto }) {
    return req.user;
  }

  @isAdmin()
  @Get('admin')
  adminRoute() {
    return { admin: true };
  }
}

@isPublic()
@Controller('public-controller')
class PublicController {
  @Get()
  publicRoute() {
    return { public: true };
  }

  @isAdmin()
  @Get('admin')
  adminRoute() {
    return { admin: true };
  }
}

@isAdmin()
@Controller('admin-controller')
class AdminController {
  @Get()
  adminRoute() {
    return { admin: true };
  }

  @isPublic()
  @Get('public')
  publicRoute() {
    return { public: true };
  }
}

interface TestUser {
  id: string;
  email: string;
  password: string | null;
  status: Status;
  userPermissionPreset: UserPermissionPreset;
  firstName: string | null;
  lastName: string | null;
  deletedAt: Date | null;
}

describe('Auth and access decorators', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let passwordHash: string;
  let users: Map<string, TestUser>;
  const user = {
    findUnique: vi.fn<
      (args: {
        where: {
          id?: string;
          email?: string;
          status?: Status;
          deletedAt?: null;
        };
      }) => Promise<TestUser | null>
    >(),
  };

  const tokenFor = (id: string) => jwt.sign({ sub: id });

  beforeAll(async () => {
    passwordHash = await hash('secret123', 4);
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [AccessController, PublicController, AdminController],
    })
      .overrideProvider(PrismaService)
      .useValue({ user })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    jwt = app.get(JwtService);
  });

  beforeEach(() => {
    users = new Map(
      [UserPermissionPreset.ADMIN, UserPermissionPreset.CLIENT].map((role) => [
        role,
        {
          id: role,
          email: `${role.toLowerCase()}@example.com`,
          password: passwordHash,
          userPermissionPreset: role,
          status: Status.ACTIVE,
          firstName: role,
          lastName: null,
          deletedAt: null,
        },
      ]),
    );
    user.findUnique.mockReset();
    user.findUnique.mockImplementation(async ({ where }) => {
      const found = [...users.values()].find((entry) =>
        where.id ? entry.id === where.id : entry.email === where.email,
      );
      if (
        !found ||
        (where.deletedAt === null && found.deletedAt !== null) ||
        (where.status !== undefined && found.status !== where.status)
      ) {
        return null;
      }
      return found;
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(['ADMIN', 'CLIENT'] as const)(
    'logs in an active %s and preserves the response contract',
    async (role) => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({
          email: `${role.toLowerCase()}@example.com`,
          password: 'secret123',
        })
        .expect(200);

      expect(response.body).toEqual({
        authToken: expect.any(String),
        userId: role,
        userPermissionPreset: role,
        firstName: role,
        lastName: null,
      });
      expect(jwt.verify(response.body.authToken)).toMatchObject({
        sub: role,
        exp: expect.any(Number),
      });
    },
  );

  it.each([
    { email: 'admin@example.com', password: 'invalid' },
    { email: 'missing@example.com', password: 'secret123' },
  ])(
    'rejects invalid credentials without exposing user details: %j',
    async (credentials) => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send(credentials)
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
    },
  );

  it.each([
    {},
    { email: 'invalid', password: 'secret123' },
    { email: 'admin@example.com', password: 'short' },
    { email: 'admin@example.com', password: 'secret123', role: 'ADMIN' },
  ])('validates login input: %j', async (payload) => {
    await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send(payload)
      .expect(400);
    expect(user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects login for inactive users', async () => {
    users.get('ADMIN')!.status = Status.INACTIVE;
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: 'admin@example.com', password: 'secret123' })
      .expect(401);

    expect(response.body.message).toBe('User account is not active');
  });

  it.each(['deleted', 'passwordless'] as const)(
    'rejects login for a %s user',
    async (state) => {
      const admin = users.get('ADMIN')!;
      if (state === 'deleted') admin.deletedAt = new Date();
      else admin.password = null;

      await request(app.getHttpServer())
        .post('/api/v1/auth')
        .send({ email: admin.email, password: 'secret123' })
        .expect(401);
    },
  );

  it.each([
    '/access-test/public',
    '/public-controller',
    '/admin-controller/public',
  ])(
    'allows anonymous access to %s, including a method overriding its controller',
    async (route) => {
      await request(app.getHttpServer()).get(route).expect(200);
      expect(user.findUnique).not.toHaveBeenCalled();
    },
  );

  it('does not require a valid token on an explicitly public route', async () => {
    await request(app.getHttpServer())
      .get('/access-test/public')
      .set('Authorization', 'Bearer invalid')
      .expect(200);
  });

  it.each(['ADMIN', 'CLIENT'])(
    'allows an authenticated %s on an undecorated route and attaches the current user',
    async (role) => {
      const response = await request(app.getHttpServer())
        .get('/access-test/private')
        .set('Authorization', `Bearer ${tokenFor(role)}`)
        .expect(200);

      expect(response.body).toEqual({
        userId: role,
        userPermissionPreset: role,
      });
    },
  );

  it.each([
    '/access-test/admin',
    '/public-controller/admin',
    '/admin-controller',
  ])(
    'restricts %s to admins and honors controller and method metadata',
    async (route) => {
      await request(app.getHttpServer()).get(route).expect(401);
      await request(app.getHttpServer())
        .get(route)
        .set('Authorization', `Bearer ${tokenFor('CLIENT')}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(route)
        .set('Authorization', `Bearer ${tokenFor('ADMIN')}`)
        .expect(200);
    },
  );

  it.each(['Basic invalid', 'Bearer', 'Bearer invalid', 'Bearer token extra'])(
    'rejects malformed authorization: %s',
    async (authorization) => {
      await request(app.getHttpServer())
        .get('/access-test/private')
        .set('Authorization', authorization)
        .expect(401);
      expect(user.findUnique).not.toHaveBeenCalled();
    },
  );

  it('rejects missing, expired, tampered and invalid-subject tokens', async () => {
    await request(app.getHttpServer()).get('/access-test/private').expect(401);
    const tokens = [
      jwt.sign({ sub: 'ADMIN' }, { expiresIn: -1 }),
      jwt.sign({ sub: 'ADMIN' }, { secret: 'another-secret' }),
      jwt.sign({ sub: 'ADMIN' }, { algorithm: 'HS384' }),
      jwt.sign({ sub: 123 }),
      jwt.sign({}),
    ];
    for (const token of tokens) {
      await request(app.getHttpServer())
        .get('/access-test/private')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    }
    expect(user.findUnique).not.toHaveBeenCalled();
  });

  it.each(['deleted', 'inactive', 'missing'] as const)(
    'rejects tokens belonging to a %s user',
    async (state) => {
      const token = tokenFor('ADMIN');
      if (state === 'missing') users.delete('ADMIN');
      else if (state === 'inactive')
        users.get('ADMIN')!.status = Status.INACTIVE;
      else users.get('ADMIN')!.deletedAt = new Date();

      await request(app.getHttpServer())
        .get('/access-test/private')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    },
  );

  it('uses the current database role, ignoring role claims in the token', async () => {
    const token = jwt.sign({ sub: 'ADMIN', userPermissionPreset: 'ADMIN' });
    users.get('ADMIN')!.userPermissionPreset = UserPermissionPreset.CLIENT;

    await request(app.getHttpServer())
      .get('/access-test/admin')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });
});
