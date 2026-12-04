import { Inject, Injectable } from '@nestjs/common';
import { PaymentsService } from '../payments/payments.service.js';
import type { CreatedOrderDto } from './dto/createdOrder.dto.js';
import type { CreateOrderDto } from './dto/createOrder.dto.js';
import type { OrderDto } from './dto/order.dto.js';
import type { OrderListDto } from './dto/orderList.dto.js';
import type { OrderQueryFiltersDto } from './dto/orderQueryFilters.dto.js';
import { CreateOrderUseCase } from './use-cases/createOrder.usecase.js';
import { GetOrderByIdUseCase } from './use-cases/getOrderById.usecase.js';
import { GetAllOrdersUseCase } from './use-cases/getAllOrders.usecase.js';

@Injectable()
export class OrdersService {
  constructor(
    @Inject(CreateOrderUseCase)
    private readonly createOrder: CreateOrderUseCase,
    @Inject(GetOrderByIdUseCase)
    private readonly getOrderById: GetOrderByIdUseCase,
    @Inject(GetAllOrdersUseCase)
    private readonly getAllOrders: GetAllOrdersUseCase,
    @Inject(PaymentsService)
    private readonly payments: PaymentsService,
  ) {}

  create(data: CreateOrderDto): Promise<CreatedOrderDto> {
    return this.createOrder.execute(data);
  }

  createCheckout(id: string) {
    return this.payments.createCheckout(id);
  }

  getById(id: string): Promise<OrderDto> {
    return this.getOrderById.execute(id);
  }

  getAll(query: OrderQueryFiltersDto): Promise<OrderListDto> {
    return this.getAllOrders.execute(query);
  }
}
