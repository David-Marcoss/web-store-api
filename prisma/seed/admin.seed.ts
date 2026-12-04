import { hash } from 'bcrypt';
import { Status, UserPermissionPreset, type PrismaClient } from '../../src/generated/prisma/client.js';

export async function seedAdminUser(prisma: Pick<PrismaClient, 'user'>) {
  const password = await hash('admin123', 12);

  return prisma.user.upsert({
    where: { email: 'admin@email.com' },
    update: {},
    create: {
      email: 'admin@email.com',
      password,
      status: Status.ACTIVE,
      userPermissionPreset: UserPermissionPreset.ADMIN,
    },
    select: {
      id: true,
      email: true,
      status: true,
      userPermissionPreset: true,
    },
  });
}
