import { Injectable } from '@nestjs/common';
import type { TxClient } from '../../../database/PrismaTransactionType.js';
import type { productsOrder } from '../../../generated/prisma/client.js';

type OrderStockItem = Pick<productsOrder, 'productId' | 'quantity'>;

@Injectable()
export class DecreaseProductsStockUseCase {
  async execute(items: readonly OrderStockItem[], tx: TxClient): Promise<void> {
    // All orders acquire product locks in the same order to avoid deadlocks.
    for (const item of [...items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    )) {
      // The atomic update locks this product until the transaction commits.
      const product = await tx.products.update({
        where: { id: item.productId },
        data: { quantity: { increment: 0 } },
        select: { quantity: true },
      });

      await tx.products.update({
        where: { id: item.productId },
        data: { quantity: Math.max(0, product.quantity - item.quantity) },
      });
    }
  }
}
