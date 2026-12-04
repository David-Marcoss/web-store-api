import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { CreateOrderUseCase } from './use-cases/createOrder.usecase.js';
import { GetOrderByIdUseCase } from './use-cases/getOrderById.usecase.js';
import { GetAllOrdersUseCase } from './use-cases/getAllOrders.usecase.js';

@Module({
  imports: [PaymentsModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    CreateOrderUseCase,
    GetOrderByIdUseCase,
    GetAllOrdersUseCase,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
