import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import type { TxClient } from '../../../database/PrismaTransactionType.js';
import { Prisma, type Products } from '../../../generated/prisma/client.js';
import { OrderStatus, Status } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type {
  CreateOrderDto,
  CreateOrderItemDto,
} from '../dto/createOrder.dto.js';
import type { OrderDto } from '../dto/order.dto.js';
import { toOrderDto } from '../orders.mapper.js';

type OrderItemData = Pick<
  Prisma.productsOrderCreateManyOrderInput,
  'productId' | 'productName' | 'unitPriceCents' | 'quantity'
>;

@Injectable()
export class CreateOrderUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(data: CreateOrderDto): Promise<OrderDto> {
    const { userId } = RequestContext.user;
    this.validateItems(data.items);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const productsById = await this.loadProductsById(tx, data.items);
        const items = this.buildOrderItems(data.items, productsById);
        const totalPriceCents = this.calculateTotalPriceCents(items);

        return this.persistOrder(tx, userId, items, totalPriceCents);
      });
    } catch (error) {
      this.handlePersistenceError(error);
    }
  }

  private validateItems(items: CreateOrderItemDto[]): void {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('Order must contain at least one item');
    }
    const productIds = new Set<string>();
    for (const item of items) {
      if (productIds.has(item.productId)) {
        throw new BadRequestException(
          'Each product may appear only once per order',
        );
      }
      productIds.add(item.productId);
    }
  }

  private async loadProductsById(
    tx: TxClient,
    items: CreateOrderItemDto[],
  ): Promise<Map<string, Products>> {
    const products = await tx.products.findMany({
      where: {
        id: { in: items.map((item) => item.productId) },
        deletedAt: null,
      },
    });

    return new Map(products.map((product) => [product.id, product]));
  }

  private buildOrderItems(
    items: CreateOrderItemDto[],
    productsById: Map<string, Products>,
  ): OrderItemData[] {
    return items.map((item) => {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new NotFoundException(`Product ${item.productId} not found`);
      }

      this.validateProductAvailability(product, item.quantity);

      return {
        productId: product.id,
        productName: product.name,
        unitPriceCents: product.priceCents,
        quantity: item.quantity,
      };
    });
  }

  private validateProductAvailability(
    product: Products,
    quantity: number,
  ): void {
    if (product.status !== Status.ACTIVE || product.priceCents <= 0) {
      throw new ConflictException(`Product ${product.id} is unavailable`);
    }

    if (product.quantity < quantity) {
      throw new ConflictException(
        `Insufficient stock for product ${product.id}`,
      );
    }
  }

  private calculateTotalPriceCents(items: OrderItemData[]): number {
    const total = items.reduce(
      (sum, item) => sum + BigInt(item.unitPriceCents) * BigInt(item.quantity),
      0n,
    );

    return Number(total);
  }

  private async persistOrder(
    tx: TxClient,
    userId: string,
    items: OrderItemData[],
    totalPriceCents: number,
  ): Promise<OrderDto> {
    const order = await tx.orders.create({
      data: {
        userId,
        status: OrderStatus.PENDING,
        totalPriceCents,
        productsOrder: { create: items },
      },
      include: { productsOrder: true },
    });

    return toOrderDto(order);
  }

  private handlePersistenceError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    ) {
      throw new ConflictException(
        'Products or order owner are no longer available',
      );
    }

    throw error;
  }
}
