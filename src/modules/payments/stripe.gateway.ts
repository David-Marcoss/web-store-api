import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import type { Payment } from '../../generated/prisma/client.js';
import { STRIPE_CLIENT } from './stripe.provider.js';

@Injectable()
export class StripeGateway {
  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe | null,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  checkoutUrls(): { success_url: string; cancel_url: string } | null {
    const success_url = this.config.get<string>('STRIPE_SUCCESS_URL');
    const cancel_url = this.config.get<string>('STRIPE_CANCEL_URL');
    if (!this.stripe || !success_url || !cancel_url) return null;
    try {
      if (
        ![success_url, cancel_url].every((url) =>
          ['http:', 'https:'].includes(new URL(url).protocol),
        )
      )
        return null;
    } catch {
      return null;
    }
    return { success_url, cancel_url };
  }

  createSession(payment: Payment): Promise<Stripe.Checkout.Session> {
    return this.client.checkout.sessions.create(
      payment.checkoutParams as unknown as Stripe.Checkout.SessionCreateParams,
      { idempotencyKey: `payment:${payment.id}` },
    );
  }

  retrieveSession(id: string): Promise<Stripe.Checkout.Session> {
    return this.client.checkout.sessions.retrieve(id);
  }

  async findSession(payment: Payment): Promise<Stripe.Checkout.Session | null> {
    // A timed-out request may already have created a session. Search every page
    // in the attempt's bounded time window before releasing the attempt.
    const sessions = this.client.checkout.sessions.list({
      created: {
        gte: Math.floor(payment.createdAt.getTime() / 1000),
        lte: Math.floor((payment.expiresAt?.getTime() ?? Date.now()) / 1000),
      },
      limit: 100,
    });
    for await (const session of sessions) {
      if (
        session.metadata?.paymentId === payment.id &&
        session.metadata?.orderId === payment.orderId
      )
        return session;
    }
    return null;
  }

  verifyEvent(
    body: Buffer | undefined,
    signature: string | undefined,
  ): Stripe.Event {
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!secret)
      throw new ServiceUnavailableException('Stripe webhook is not configured');
    if (!body || !signature)
      throw new BadRequestException('Missing webhook body or signature');
    const client = this.client;
    try {
      return client.webhooks.constructEvent(body, signature, secret);
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature');
    }
  }

  private get client(): Stripe {
    if (!this.stripe)
      throw new ServiceUnavailableException('Stripe is not configured');
    return this.stripe;
  }
}
