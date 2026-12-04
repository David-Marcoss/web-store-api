import { Inject, Injectable } from '@nestjs/common';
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
  ) {}

  create(data: CreateOrderDto): Promise<OrderDto> {
    return this.createOrder.execute(data);
  }

  getById(id: string): Promise<OrderDto> {
    return this.getOrderById.execute(id);
  }

  getAll(query: OrderQueryFiltersDto): Promise<OrderListDto> {
    return this.getAllOrders.execute(query);
  }
}
