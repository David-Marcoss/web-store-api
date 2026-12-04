import type { INestApplication } from '@nestjs/common';
import { compare, hash } from 'bcrypt';
import { seedAdminUser } from '../prisma/seed/admin.seed.js';
import { PrismaService } from '../src/database/PrismaService.js';
import { createE2eApp } from './create-e2e-app.js';

describe('Admin seed (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates one active admin with a bcrypt password and preserves it on subsequent runs', async () => {
    const rollback = new Error('Rollback seed test');

    await expect(
      prisma.$transaction(
        async (tx) => {
          const email = 'admin@email.com';
          await tx.user.deleteMany({ where: { email } });
          const usersBefore = await tx.user.count();
          const productsBefore = await tx.products.count();

          await seedAdminUser(tx);
          const admin = await tx.user.findUniqueOrThrow({ where: { email } });

          expect(admin).toMatchObject({
            email,
            status: 'ACTIVE',
            userPermissionPreset: 'ADMIN',
            deletedAt: null,
          });
          expect(admin.password).not.toBe('admin123');
          expect(await compare('admin123', admin.password!)).toBe(true);
          expect(await compare('invalid', admin.password!)).toBe(false);
          expect(await tx.user.count()).toBe(usersBefore + 1);
          expect(await tx.products.count()).toBe(productsBefore);

          await seedAdminUser(tx);
          expect(await tx.user.findUnique({ where: { email } })).toEqual(admin);
          expect(await tx.user.count({ where: { email } })).toBe(1);

          const updatedPassword = await hash('changed-password', 4);
          await tx.user.update({
            where: { email },
            data: { password: updatedPassword },
          });
          await seedAdminUser(tx);
          expect(await tx.user.findUnique({ where: { email } })).toMatchObject({
            id: admin.id,
            password: updatedPassword,
          });

          throw rollback;
        },
        { timeout: 10_000 },
      ),
    ).rejects.toBe(rollback);
  });
});
