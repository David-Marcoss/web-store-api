import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { seedAdminUser } from './admin.seed.js';
import { seedProducts } from './products.seed.js';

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
  const products = await seedProducts(prisma);
  console.info(`Seed de produtos concluído: ${products.count} cadastrados.`);
} catch (error) {
  console.error('Falha ao executar o seed:', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
