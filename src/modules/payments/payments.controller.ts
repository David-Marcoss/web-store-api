import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { isPublic } from '../auth/decorators/isPublic.decorator.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@Controller('api/v1/payments')
export class PaymentsController {
  constructor(
    @Inject(PaymentsService) private readonly payments: PaymentsService,
  ) {}

  @Post('stripe/webhook')
  @HttpCode(200)
  @isPublic()
  @ApiOperation({ summary: 'Process a signed Stripe Checkout webhook' })
  @ApiHeader({ name: 'Stripe-Signature', required: true })
  @ApiResponse({
    status: 200,
    description: 'Event processed, already processed or ignored',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid signature or inconsistent transaction',
  })
  @ApiResponse({ status: 503, description: 'Stripe webhook is not configured' })
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    await this.payments.webhook(req.rawBody, signature);
    return { received: true };
  }
}
