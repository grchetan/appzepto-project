import crypto from 'crypto';
import { env } from '../config/env';
import { assertValidTransition } from '../domain/orderStateMachine';
import { queueManager } from '../jobs/queueManager';
import { IOrder, Order } from '../models/Order';
import { WebhookEvent } from '../models/WebhookEvent';
import { Errors } from '../utils/errors';
import { commitOrderInventory, releaseOrderInventory } from './inventoryService';
import { dispatchOrderWhatsApp } from './whatsappService';

export type SimulatedOutcome = 'SUCCESS' | 'FAILED' | 'TIMEOUT';

export interface ProcessPaymentInput {
  orderId: string;
  userId: string;
  isAdmin: boolean;
  simulateOutcome?: SimulatedOutcome;
  paymentMethod?: 'UPI' | 'CARD' | 'NETBANKING';
}

export interface PaymentResult {
  order: IOrder;
  outcome: SimulatedOutcome;
  transactionId: string;
}

export async function processPayment(input: ProcessPaymentInput): Promise<PaymentResult> {
  const order = await Order.findById(input.orderId);
  if (!order) {
    throw Errors.notFound('Order', 'ORDER_NOT_FOUND');
  }

  if (!input.isAdmin && order.userId.toString() !== input.userId) {
    throw Errors.forbidden('You can only pay for your own orders');
  }

  if (order.status === 'PAID') {
    throw Errors.conflict('Order has already been paid', 'ORDER_ALREADY_PAID');
  }

  if (order.reservationExpiresAt <= new Date() && order.status === 'PENDING') {
    await releaseOrderInventory(order._id);
    order.status = 'CANCELLED';
    order.stateHistory.push({
      from: 'PENDING',
      to: 'CANCELLED',
      reason: 'Reservation expired before payment attempt',
      actorId: input.userId,
      at: new Date(),
    });
    await order.save();
    throw Errors.conflict('Order reservation has expired', 'RESERVATION_EXPIRED');
  }

  // Transition PENDING -> PAYMENT_PROCESSING (if currently PENDING)
  if (order.status === 'PENDING') {
    assertValidTransition(order.status, 'PAYMENT_PROCESSING');
    order.status = 'PAYMENT_PROCESSING';
    order.stateHistory.push({
      from: 'PENDING',
      to: 'PAYMENT_PROCESSING',
      reason: 'Payment initiated with provider',
      actorId: input.userId,
      at: new Date(),
    });
  } else if (order.status !== 'PAYMENT_PROCESSING') {
    throw Errors.badRequest(
      `Cannot initiate payment when order is in ${order.status} state`,
      undefined,
      'INVALID_STATE_FOR_PAYMENT'
    );
  }

  const outcome: SimulatedOutcome = input.simulateOutcome ?? 'SUCCESS';
  const transactionId = `txn_${crypto.randomBytes(8).toString('hex')}`;

  order.paymentInfo = {
    provider: 'MOCK_GATEWAY',
    method: input.paymentMethod ?? 'CARD',
    transactionId,
    status: outcome === 'SUCCESS' ? 'SUCCESS' : outcome === 'FAILED' ? 'FAILED' : 'TIMEOUT',
    simulatedOutcome: outcome,
    ...(outcome === 'SUCCESS' ? { paidAt: new Date() } : {}),
    ...(outcome === 'FAILED' ? { failureReason: 'Mock payment provider declined card' } : {}),
    ...(outcome === 'TIMEOUT'
      ? { failureReason: 'Gateway timeout; awaiting asynchronous webhook confirmation' }
      : {}),
  };

  if (outcome === 'SUCCESS') {
    assertValidTransition('PAYMENT_PROCESSING', 'PAID');
    order.status = 'PAID';
    order.stateHistory.push({
      from: 'PAYMENT_PROCESSING',
      to: 'PAID',
      reason: `Payment succeeded (${transactionId})`,
      actorId: input.userId,
      at: new Date(),
    });
    await order.save();
    await commitOrderInventory(order.items);
    await queueManager.enqueueOrderConfirmationEmail(order._id.toString());
    dispatchOrderWhatsApp(order);
    return { order, outcome, transactionId };
  }

  if (outcome === 'FAILED') {
    assertValidTransition('PAYMENT_PROCESSING', 'PAYMENT_FAILED');
    order.status = 'PAYMENT_FAILED';
    order.stateHistory.push({
      from: 'PAYMENT_PROCESSING',
      to: 'PAYMENT_FAILED',
      reason: `Payment declined (${transactionId})`,
      actorId: input.userId,
      at: new Date(),
    });
    await order.save();
    await releaseOrderInventory(order._id);
    dispatchOrderWhatsApp(order);
    return { order, outcome, transactionId };
  }

  // TIMEOUT: Order stays in PAYMENT_PROCESSING so a webhook or expiry job resolves it cleanly
  await order.save();
  return { order, outcome: 'TIMEOUT', transactionId };
}

export function verifyWebhookSignature(rawPayload: string, signatureHeader?: string): boolean {
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', env.webhookSecret)
    .update(rawPayload)
    .digest('hex');
  if (signatureHeader.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
}

export interface PaymentWebhookInput {
  eventId: string;
  eventType: 'payment.succeeded' | 'payment.failed';
  orderId: string;
  transactionId?: string;
  reason?: string;
}

export async function processPaymentWebhook(input: PaymentWebhookInput): Promise<{
  duplicate: boolean;
  orderStatus: string;
}> {
  // Idempotency guard via unique index on WebhookEvent.eventId
  const existingEvent = await WebhookEvent.findOne({ eventId: input.eventId }).lean();
  if (existingEvent) {
    const existingOrder = await Order.findById(input.orderId).select('status').lean();
    return {
      duplicate: true,
      orderStatus: existingOrder?.status ?? 'UNKNOWN',
    };
  }

  try {
    await WebhookEvent.create({
      eventId: input.eventId,
      provider: 'MOCK_STRIPE',
      eventType: input.eventType,
      orderId: input.orderId,
      payload: input,
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      const existingOrder = await Order.findById(input.orderId).select('status').lean();
      return {
        duplicate: true,
        orderStatus: existingOrder?.status ?? 'UNKNOWN',
      };
    }
    throw err;
  }

  const order = await Order.findById(input.orderId);
  if (!order) {
    throw Errors.notFound('Order', 'ORDER_NOT_FOUND');
  }

  if (input.eventType === 'payment.succeeded') {
    if (order.status === 'PAID') {
      return { duplicate: false, orderStatus: order.status };
    }
    if (order.status === 'PENDING') {
      order.status = 'PAYMENT_PROCESSING';
      order.stateHistory.push({
        from: 'PENDING',
        to: 'PAYMENT_PROCESSING',
        reason: 'Webhook initiated payment transition',
        actorId: 'WEBHOOK',
        at: new Date(),
      });
    }
    assertValidTransition(order.status, 'PAID');
    const prev = order.status;
    order.status = 'PAID';
    order.paymentInfo = {
      ...order.paymentInfo,
      provider: 'MOCK_STRIPE',
      transactionId: input.transactionId ?? order.paymentInfo.transactionId ?? `wh_${input.eventId}`,
      status: 'SUCCESS',
      paidAt: new Date(),
    };
    order.stateHistory.push({
      from: prev,
      to: 'PAID',
      reason: `Payment confirmed via webhook (${input.eventId})`,
      actorId: 'WEBHOOK',
      at: new Date(),
    });
    await order.save();
    await commitOrderInventory(order.items);
    await queueManager.enqueueOrderConfirmationEmail(order._id.toString());
    dispatchOrderWhatsApp(order);
    return { duplicate: false, orderStatus: order.status };
  }

  // payment.failed
  if (order.status === 'PAYMENT_FAILED' || order.status === 'CANCELLED') {
    return { duplicate: false, orderStatus: order.status };
  }
  if (order.status === 'PENDING') {
    order.status = 'PAYMENT_PROCESSING';
  }
  assertValidTransition(order.status, 'PAYMENT_FAILED');
  const prev = order.status;
  order.status = 'PAYMENT_FAILED';
  order.paymentInfo = {
    ...order.paymentInfo,
    provider: 'MOCK_STRIPE',
    transactionId: input.transactionId ?? order.paymentInfo.transactionId,
    status: 'FAILED',
    failureReason: input.reason ?? 'Payment failed via webhook notification',
  };
  order.stateHistory.push({
    from: prev,
    to: 'PAYMENT_FAILED',
    reason: `Payment failed via webhook (${input.eventId})`,
    actorId: 'WEBHOOK',
    at: new Date(),
  });
  await order.save();
  await releaseOrderInventory(order._id);
  dispatchOrderWhatsApp(order);
  return { duplicate: false, orderStatus: order.status };
}
