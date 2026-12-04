import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcrypt';
import request from 'supertest';
import { PrismaService } from '../src/database/PrismaService.js';
import { UserPermissionPreset } from '../src/generated/prisma/enums.js';

export async function createE2eUser(
  app: INestApplication,
  userPermissionPreset: UserPermissionPreset = UserPermissionPreset.ADMIN,
) {
  const prisma = app.get(PrismaService);
  const password = 'test123456';
  const user = await prisma.user.create({
    data: {
      email: `e2e-auth-${randomUUID()}@example.com`,
      password: await hash(password, 4),
      userPermissionPreset,
    },
  });

  try {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth')
      .send({ email: user.email, password })
      .expect(200);

    if (typeof response.body.authToken !== 'string') {
      throw new Error('Login did not return an authentication token.');
    }

    return { ...user, password, authToken: response.body.authToken as string };
  } catch (error) {
    await prisma.user.delete({ where: { id: user.id } });
    throw error;
  }
}
