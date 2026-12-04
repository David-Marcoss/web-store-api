import { BadRequestException, NotFoundException } from '@nestjs/common';
import type Stripe from 'stripe';
import type { TxClient } from '../../database/PrismaTransactionType.js';
import type { Payment } from '../../generated/prisma/client.js';

/**
 * Serializes checkout and webhook mutations for the same order. Call inside an
 * interactive transaction and persist changes with the same tx; the row lock
 * is held until that transaction commits or rolls back.
 */
export async function lockOrder(tx: TxClient, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.orders.findUnique({
    where: { id: orderId },
    include: { productsOrder: true },
  });
  if (!order) throw new NotFoundException('Order not found');
  return order;
}

export function validateSession(
  payment: Payment,
  session: Stripe.Checkout.Session,
): void {
  if (
    (payment.sessionId !== null && payment.sessionId !== session.id) ||
    session.metadata?.paymentId !== payment.id ||
    session.metadata?.orderId !== payment.orderId ||
    session.client_reference_id !== payment.orderId ||
    session.mode !== 'payment' ||
    session.amount_total !== payment.amountCents ||
    session.currency !== payment.currency
  ) {
    throw new BadRequestException('Stripe session does not match the payment');
  }
}
