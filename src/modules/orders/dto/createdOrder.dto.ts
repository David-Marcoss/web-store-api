import { ApiProperty } from '@nestjs/swagger';
import { CheckoutDto } from '../../payments/dto/checkout.dto.js';
import { OrderDto } from './order.dto.js';

export class CreatedOrderDto extends OrderDto {
  @ApiProperty({ type: CheckoutDto, nullable: true })
  checkout: CheckoutDto | null;

  @ApiProperty({ enum: ['CHECKOUT_UNAVAILABLE'], nullable: true })
  checkoutError: 'CHECKOUT_UNAVAILABLE' | null;
}
