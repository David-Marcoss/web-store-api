import { ApiProperty } from '@nestjs/swagger';
import { CheckoutDto } from '../../payments/dto/checkout.dto.js';
import { OrderDto } from './order.dto.js';

export class CreatedOrderDto extends OrderDto {
  @ApiProperty({
    type: CheckoutDto,
    nullable: true,
    description:
      'Checkout session, or null when the saved order needs a checkout retry',
  })
  checkout: CheckoutDto | null;

  @ApiProperty({
    type: String,
    enum: ['CHECKOUT_UNAVAILABLE'],
    nullable: true,
    description:
      'Null on checkout success; otherwise retry POST /api/v1/orders/:id/checkout',
  })
  checkoutError: 'CHECKOUT_UNAVAILABLE' | null;
}
