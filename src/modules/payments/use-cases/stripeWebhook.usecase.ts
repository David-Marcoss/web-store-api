import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { OrderStatus, PaymentStatus } from '../../../generated/prisma/enums.js';
import { DecreaseProductsStockUseCase } from '../../products/use-cases/decreaseProductsStock.usecase.js';
import { lockOrder, validateSession } from '../payment.persistence.js';
import { StripeGateway } from '../stripe.gateway.js';

@Injectable()
export class StripeWebhookUseCase {
  private readonly logger = new Logger(StripeWebhookUseCase.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StripeGateway) private readonly stripe: StripeGateway,
    @Inject(DecreaseProductsStockUseCase)
    private readonly decreaseProductsStock: DecreaseProductsStockUseCase,
  ) {}

  async execute(
    body: Buffer | undefined,
    signature: string | undefined,
  ): Promise<void> {
    const event = this.stripe.verifyEvent(body, signature);
    if (
      event.type !== 'checkout.session.completed' &&
      event.type !== 'checkout.session.expired'
    )
      return;
    if (
      await this.prisma.stripeWebhookEvent.findUnique({
        where: { eventId: event.id },
      })
    )
      return;

    let session = event.data.object;

    const payment =
      (await this.prisma.payment.findUnique({
        where: { sessionId: session.id },
      })) ??
      (session.metadata?.paymentId
        ? await this.prisma.payment.findUnique({
            where: { id: session.metadata.paymentId },
          })
        : null);

    if (!payment) {
      this.logger.warn(`Ignoring unrelated Stripe session ${session.id}`);
      return;
    }

    try {
      validateSession(payment, session);
      // The webhook can arrive before checkout.sessions.create returns locally.
      if (!payment.sessionId) {
        session = await this.stripe.retrieveSession(session.id);
        validateSession(payment, session);
      }

      await this.prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, payment.orderId);
        if (
          await tx.stripeWebhookEvent.findUnique({
            where: { eventId: event.id },
          })
        )
          return;
        const current = await tx.payment.findUniqueOrThrow({
          where: { id: payment.id },
        });

        validateSession(current, session);

        if (
          current.amountCents !== order.totalPriceCents ||
          current.currency !== 'brl'
        ) {
          throw new BadRequestException('Payment does not match the order');
        }

        if (event.type === 'checkout.session.completed') {
          if (
            session.status !== 'complete' ||
            session.payment_status !== 'paid'
          ) {
            throw new BadRequestException('Checkout has not been paid');
          }

          if (current.status !== PaymentStatus.PAID) {
            const approved = await tx.payment.findFirst({
              where: { orderId: order.id, status: PaymentStatus.PAID },
            });
            if (
              current.status !== PaymentStatus.PENDING ||
              order.status !== OrderStatus.PENDING ||
              approved
            ) {
              throw new BadRequestException(
                'Order or payment cannot be approved',
              );
            }
            await this.decreaseProductsStock.execute(order.productsOrder, tx);
            await tx.payment.update({
              where: { id: current.id },
              data: {
                status: PaymentStatus.PAID,
                paidAt: new Date(),
                sessionId: session.id,
                expiresAt: new Date(session.expires_at * 1000),
              },
            });
            await tx.orders.update({
              where: { id: order.id },
              data: { status: OrderStatus.PAID },
            });
          }
        } else if (current.status === PaymentStatus.PENDING) {
          if (
            session.status !== 'expired' ||
            session.payment_status === 'paid'
          ) {
            throw new BadRequestException('Checkout has not expired');
          }
          await tx.payment.update({
            where: { id: current.id },
            data: { status: PaymentStatus.EXPIRED, sessionId: session.id },
          });
        }

        await tx.stripeWebhookEvent.create({
          data: { eventId: event.id, type: event.type, sessionId: session.id },
        });
      });
    } catch (error) {
      this.logger.error(
        `Stripe event ${event.id} failed for payment ${payment.id}`,
      );
      throw error;
    }
  }
}
