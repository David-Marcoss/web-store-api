import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { OrderDto } from '../dto/order.dto.js';
import { toOrderDto } from '../orders.mapper.js';

@Injectable()
export class GetOrderByIdUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(id: string): Promise<OrderDto> {
    const actor = RequestContext.user;
    
    const order = await this.prisma.orders.findUnique({
      where: { id },
      include: { productsOrder: true },
    });
    
    if (!order) throw new NotFoundException('Order not found');
    
    if (
      actor.userPermissionPreset !== UserPermissionPreset.ADMIN &&
      order.userId !== actor.userId
    ) {
      throw new ForbiddenException('You may only access your own orders');
    }
    
    return toOrderDto(order);
  }
}
