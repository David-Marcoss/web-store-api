import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateOrderDto } from './dto/createOrder.dto.js';
import { OrderDto } from './dto/order.dto.js';
import { OrderListDto } from './dto/orderList.dto.js';
import { OrderQueryFiltersDto } from './dto/orderQueryFilters.dto.js';
import { OrdersService } from './orders.service.js';
import { CreatedOrderDto } from './dto/createdOrder.dto.js';
import { CheckoutDto } from '../payments/dto/checkout.dto.js';

@ApiTags('orders')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Authentication required' })
@Controller('api/v1/orders')
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly ordersService: OrdersService,
  ) {}

  @ApiOperation({
    summary:
      'Create a pending order for the logged user without reserving stock',
    description:
      'Prices and names are recorded from the catalog. The order is committed before checkout is attempted. A checkout failure still returns 201 with checkoutError CHECKOUT_UNAVAILABLE; retry checkout using the saved order ID.',
  })
  @ApiResponse({
    status: 201,
    type: CreatedOrderDto,
    description:
      'Order saved; checkout may be unavailable and retried by order ID',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid items or repeated products',
  })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @ApiResponse({
    status: 409,
    description: 'Unavailable product or insufficient stock',
  })
  @Post()
  create(@Body() data: CreateOrderDto): Promise<CreatedOrderDto> {
    return this.ordersService.create(data);
  }

  @Post(':id/checkout')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Create or reuse checkout for a pending order',
    description:
      'No request body. The owner or an administrator may reuse an open session or create a new attempt after expiration. Redirecting to the success URL does not approve the order; approval requires a signed webhook.',
  })
  @ApiResponse({ status: 200, type: CheckoutDto })
  @ApiResponse({ status: 403, description: 'Order belongs to another user' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({
    status: 409,
    description: 'Order is closed or payment awaits confirmation',
  })
  @ApiResponse({
    status: 503,
    description: 'Checkout unavailable; retry with this order ID',
  })
  createCheckout(@Param('id') id: string): Promise<CheckoutDto> {
    return this.ordersService.createCheckout(id);
  }

  @ApiOperation({
    summary: 'Get an order: clients can only access their own orders',
  })
  @ApiResponse({ status: 200, type: OrderDto })
  @ApiResponse({ status: 403, description: 'Order belongs to another user' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @Get(':id')
  getById(@Param('id') id: string): Promise<OrderDto> {
    return this.ordersService.getById(id);
  }

  @ApiOperation({ summary: 'List accessible orders with pagination' })
  @ApiResponse({ status: 200, type: OrderListDto })
  @ApiResponse({ status: 400, description: 'Invalid filters' })
  @ApiResponse({
    status: 403,
    description: 'Client tried to filter another user',
  })
  @Get()
  getAll(@Query() query: OrderQueryFiltersDto): Promise<OrderListDto> {
    return this.ordersService.getAll(query);
  }
}
