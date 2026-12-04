import type { Prisma } from '../../generated/prisma/client.js';
import type { OrderDto } from './dto/order.dto.js';

type OrderWithItems = Prisma.ordersGetPayload<{
  include: { productsOrder: true };
}>;

export function toOrderDto(order: OrderWithItems): OrderDto {
  return {
    id: order.id,
    userId: order.userId,
    status: order.status,
    totalPriceCents: order.totalPriceCents,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: [...order.productsOrder]
      .sort((a, b) => a.productId.localeCompare(b.productId))
      .map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        totalPriceCents: item.unitPriceCents * item.quantity,
      })),
  };
}
