import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { seedAdminUser } from './admin.seed.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required to run the seed.');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

try {
  const admin = await seedAdminUser(prisma);
  console.info(`Seed concluído para ${admin.email}.`);
} catch (error) {
  console.error('Falha ao executar o seed:', error);
} finally {
  await prisma.$disconnect();
}
