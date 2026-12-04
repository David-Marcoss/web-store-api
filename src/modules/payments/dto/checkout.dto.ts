import { ApiProperty } from '@nestjs/swagger';

export class CheckoutDto {
  @ApiProperty({ description: 'Local payment attempt ID' })
  paymentId: string;

  @ApiProperty({
    description: 'Stripe Checkout Session ID',
    example: 'cs_test_example',
  })
  sessionId: string;

  @ApiProperty({
    description: 'URL of the open Stripe Checkout Session',
    format: 'uri',
  })
  url: string;

  @ApiProperty({
    description:
      'Absolute expiration of the session; initially 24 hours after creation',
    type: String,
    format: 'date-time',
  })
  expiresAt: Date;
}
