import {
  Status,
  type PrismaClient,
} from '../../src/generated/prisma/client.js';

export const SEED_PRODUCTS = [
  {
    id: 'seed-product-camiseta',
    name: 'Camiseta básica',
    priceCents: 5990,
    quantity: 50,
    status: Status.ACTIVE,
  },
  {
    id: 'seed-product-calca-jeans',
    name: 'Calça jeans',
    priceCents: 14990,
    quantity: 30,
    status: Status.ACTIVE,
  },
  {
    id: 'seed-product-tenis',
    name: 'Tênis casual',
    priceCents: 19990,
    quantity: 20,
    status: Status.ACTIVE,
  },
  {
    id: 'seed-product-mochila',
    name: 'Mochila',
    priceCents: 12990,
    quantity: 25,
    status: Status.ACTIVE,
  },
  {
    id: 'seed-product-bone',
    name: 'Boné',
    priceCents: 3990,
    quantity: 40,
    status: Status.ACTIVE,
  },
];

export function seedProducts(prisma: Pick<PrismaClient, 'products'>) {
  // Stable IDs prevent duplicates without restoring prices or purchased stock.
  return prisma.products.createMany({
    data: SEED_PRODUCTS,
    skipDuplicates: true,
  });
}
