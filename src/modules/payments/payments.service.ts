import { Inject, Injectable } from '@nestjs/common';
import { CreateCheckoutUseCase } from './use-cases/createCheckout.usecase.js';
import { StripeWebhookUseCase } from './use-cases/stripeWebhook.usecase.js';

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(CreateCheckoutUseCase)
    private readonly checkout: CreateCheckoutUseCase,
    @Inject(StripeWebhookUseCase)
    private readonly stripeWebhook: StripeWebhookUseCase,
  ) {}

  createCheckout(orderId: string) {
    return this.checkout.execute(orderId);
  }

  webhook(body: Buffer | undefined, signature: string | undefined) {
    return this.stripeWebhook.execute(body, signature);
  }
}
