import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { OrderListDto } from '../dto/orderList.dto.js';
import type { OrderQueryFiltersDto } from '../dto/orderQueryFilters.dto.js';
import { toOrderDto } from '../orders.mapper.js';

@Injectable()
export class GetAllOrdersUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute({
    page,
    perPage,
    status,
    userId,
  }: OrderQueryFiltersDto): Promise<OrderListDto> {
    const actor = RequestContext.user;
    const isAdmin = actor.userPermissionPreset === UserPermissionPreset.ADMIN;

    if (!isAdmin && userId !== undefined && userId !== actor.userId) {
      throw new ForbiddenException('You may only list your own orders');
    }

    const skip = (page - 1) * perPage;

    const where = { userId: isAdmin ? userId : actor.userId, status };
    const [total, orders] = await this.prisma.$transaction([
      this.prisma.orders.count({ where }),
      this.prisma.orders.findMany({
        where,
        include: { productsOrder: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: perPage,
      }),
    ]);

    const lastPage = Math.ceil(total / perPage);

    return {
      data: orders.map(toOrderDto),
      meta: {
        total,
        lastPage,
        currentPage: page,
        perPage,
        prev: page > 1 ? page - 1 : null,
        next: page < lastPage ? page + 1 : null,
      },
    };
  }
}
