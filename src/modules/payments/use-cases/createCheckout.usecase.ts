import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { PrismaService } from '../../../database/PrismaService.js';
import { type Payment, Prisma } from '../../../generated/prisma/client.js';
import {
  OrderStatus,
  PaymentStatus,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { CheckoutDto } from '../dto/checkout.dto.js';
import { lockOrder, validateSession } from '../payment.persistence.js';
import { StripeGateway } from '../stripe.gateway.js';

@Injectable()
export class CreateCheckoutUseCase {
  private readonly logger = new Logger(CreateCheckoutUseCase.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StripeGateway) private readonly stripe: StripeGateway,
  ) {}

  async execute(orderId: string): Promise<CheckoutDto> {
    const actor = RequestContext.user;

    for (let attempt = 0; attempt < 3; attempt++) {
      
      const payment = await this.prepare(orderId, actor);
     
      if (!payment.checkoutParams)
        throw new ServiceUnavailableException(
          'Stripe checkout is not configured',
        );

      let session: Stripe.Checkout.Session | null;
      if (payment.sessionId) {
        session = await this.remote(() =>
          this.stripe.retrieveSession(payment.sessionId!),
        );
      } else if (
        payment.expiresAt &&
        payment.expiresAt.getTime() <= Date.now()
      ) {
        // Never reuse an old key after Stripe can prune it. The persisted absolute
        // expiration also prevents an old in-flight request creating a live session.
        session = await this.remote(() => this.stripe.findSession(payment));
        if (!session) {
          await this.expire(payment);
          continue;
        }
      } else {
        session = await this.createOrRecover(payment);
      }

      validateSession(payment, session);
      if (session.status === 'expired') {
        await this.expire(payment, session.id);
        continue;
      }
      if (session.status !== 'open' || session.payment_status !== 'unpaid') {
        throw new ConflictException('Payment is awaiting webhook confirmation');
      }
      if (!session.url)
        throw new ServiceUnavailableException(
          'Stripe checkout URL is unavailable',
        );

      return this.prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, orderId);
        const current = await tx.payment.findUniqueOrThrow({
          where: { id: payment.id },
        });
        if (
          order.status !== OrderStatus.PENDING ||
          current.status !== PaymentStatus.PENDING
        ) {
          throw new ConflictException('Order or payment is no longer pending');
        }
        validateSession(current, session);
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            sessionId: session.id,
            checkoutUrl: session.url,
            expiresAt: new Date(session.expires_at * 1000),
          },
        });
        return {
          paymentId: payment.id,
          sessionId: session.id,
          url: session.url!,
          expiresAt: new Date(session.expires_at * 1000),
        };
      });
    }
    throw new ServiceUnavailableException('Please retry checkout');
  }

  private prepare(
    orderId: string,
    actor: typeof RequestContext.user,
  ): Promise<Payment> {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);

      if (
        actor.userPermissionPreset !== UserPermissionPreset.ADMIN &&
        order.userId !== actor.userId
      ) {
        throw new ForbiddenException('You may only access your own orders');
      }

      if (
        order.status !== OrderStatus.PENDING ||
        (await tx.payment.findFirst({
          where: { orderId, status: PaymentStatus.PAID },
        }))
      ) {
        throw new ConflictException(
          'Only pending unpaid orders can generate checkout',
        );
      }

      let payment = await tx.payment.findFirst({
        where: { orderId, status: PaymentStatus.PENDING },
      });

      payment ??= await tx.payment.create({
        data: {
          id: randomUUID(),
          orderId,
          amountCents: order.totalPriceCents,
          currency: 'brl',
        },
      });

      const urls = this.stripe.checkoutUrls();
      if (!payment.checkoutParams && urls) {
        const expiresAt = new Date(
          Math.floor(Date.now() / 1000) * 1000 + 24 * 60 * 60 * 1000,
        );
        const params: Stripe.Checkout.SessionCreateParams = {
          ...urls,
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          client_reference_id: orderId,
          metadata: { orderId, paymentId: payment.id },
          expires_at: expiresAt.getTime() / 1000,
          line_items: [...order.productsOrder]
            .sort((a, b) => a.productId.localeCompare(b.productId))
            .map((item) => ({
              quantity: item.quantity,
              price_data: {
                currency: 'brl',
                unit_amount: item.unitPriceCents,
                product_data: { name: item.productName },
              },
            })),
        };
        
        payment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            checkoutParams: params as unknown as Prisma.InputJsonValue,
            expiresAt,
          },
        });
      }
      return payment;
    });
  }

  private async createOrRecover(
    payment: Payment,
  ): Promise<Stripe.Checkout.Session> {
    try {
      return await this.stripe.createSession(payment);
    } catch (error) {
      // A lost response or Stripe 5xx does not prove that session creation failed.
      const recovered = await this.remote(() =>
        this.stripe.findSession(payment),
      );
      if (recovered) return recovered;
      if (
        error instanceof Stripe.errors.StripeInvalidRequestError &&
        error.statusCode === 400
      ) {
        await this.prisma.$transaction(async (tx) => {
          await lockOrder(tx, payment.orderId);
          await tx.payment.updateMany({
            where: {
              id: payment.id,
              status: PaymentStatus.PENDING,
              sessionId: null,
            },
            data: { status: PaymentStatus.FAILED },
          });
        });
      }
      this.logger.warn(`Checkout unavailable for payment ${payment.id}`);
      throw new ServiceUnavailableException(
        'Stripe checkout is temporarily unavailable',
      );
    }
  }

  private async expire(payment: Payment, sessionId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      await tx.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.EXPIRED,
          ...(sessionId ? { sessionId } : {}),
        },
      });
    });
  }

  private async remote<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch {
      throw new ServiceUnavailableException(
        'Stripe checkout is temporarily unavailable',
      );
    }
  }
}
