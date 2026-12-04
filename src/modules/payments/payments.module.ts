import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { StripeGateway } from './stripe.gateway.js';
import { StripeProvider } from './stripe.provider.js';
import { CreateCheckoutUseCase } from './use-cases/createCheckout.usecase.js';
import { StripeWebhookUseCase } from './use-cases/stripeWebhook.usecase.js';

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    StripeProvider,
    StripeGateway,
    CreateCheckoutUseCase,
    StripeWebhookUseCase,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
