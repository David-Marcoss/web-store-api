import { Test } from '@nestjs/testing';
import type Stripe from 'stripe';
import { STRIPE_CLIENT } from '../src/modules/payments/stripe.provider.js';
import { AppModule } from '../src/app.module.js';
import { createValidationPipe } from '../src/config/validation.js';
import { PrismaService } from '../src/database/PrismaService.js';
import { getTestDatabaseUrl } from './test-database.js';

export async function createE2eApp(stripe: Stripe | null = null) {
  const databaseUrl = getTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error('E2E DATABASE_URL must match TEST_DATABASE_URL.');
  }

  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(stripe)
    .compile();
  const app = module.createNestApplication({ rawBody: true });
  app.useGlobalPipes(createValidationPipe());

  try {
    await app.init();
    const prisma = app.get(PrismaService);
    const [database] = await prisma.$queryRaw<{ name: string }[]>`
      SELECT current_database() AS name
    `;

    if (database?.name !== new URL(databaseUrl).pathname.slice(1)) {
      throw new Error(
        'E2E connection is not using the configured test database.',
      );
    }

    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
