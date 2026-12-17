import crypto from 'crypto';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { assertValidTransition } from '../domain/orderStateMachine';
import { calculateOrderPricing } from '../domain/pricing';
import { Cart } from '../models/Cart';
import { IOrder, IOrderItem, IShippingAddress, Order, OrderStatus } from '../models/Order';
import { Product } from '../models/Product';
import { Errors } from '../utils/errors';
import { releaseOrderInventory, reserveInventoryForItems, ReservationItem } from './inventoryService';
import { dispatchOrderWhatsApp } from './whatsappService';

export interface CreateOrderItemInput {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface CreateOrderInput {
  userId: string;
  shippingAddress: IShippingAddress;
  items?: CreateOrderItemInput[];
  idempotencyKey?: string;
  clearCart?: boolean;
}

function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AET-${datePart}-${randomPart}`;
}

export async function createOrderWithReservation(input: CreateOrderInput): Promise<IOrder> {
  const userObjId = new Types.ObjectId(input.userId);
  let rawItems = input.items;
  let usedCartId: Types.ObjectId | null = null;

  if (!rawItems || rawItems.length === 0) {
    const cart = await Cart.findOne({ userId: userObjId });
    if (!cart || cart.items.length === 0) {
      throw Errors.badRequest('Your cart is empty', undefined, 'EMPTY_CART');
    }
    usedCartId = cart._id;
    rawItems = cart.items.map((item) => ({
      productId: item.productId.toString(),
      variantId: item.variantId.toString(),
      quantity: item.quantity,
    }));
  }

  // Merge duplicate (productId, variantId) lines if client supplied repeated entries
  const mergedMap = new Map<string, CreateOrderItemInput>();
  for (const item of rawItems) {
    const key = `${item.productId}:${item.variantId}`;
    const existing = mergedMap.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      mergedMap.set(key, { ...item });
    }
  }
  const requestedItems = Array.from(mergedMap.values());

  // Fetch authoritative prices & product metadata from DB (never trust frontend prices)
  const productIds = Array.from(new Set(requestedItems.map((i) => i.productId)));
  const products = await Product.find({ _id: { $in: productIds }, isActive: true }).lean();
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  const reservationItems: ReservationItem[] = [];
  const lineInputs: Array<{
    productId: Types.ObjectId;
    variantId: Types.ObjectId;
    productName: string;
    sku: string;
    size: string;
    color: string;
    image?: string;
    unitPrice: number;
    discountPercent: number;
    quantity: number;
  }> = [];

  for (const reqItem of requestedItems) {
    const product = productMap.get(reqItem.productId);
    if (!product) {
      throw Errors.notFound('Product', 'PRODUCT_NOT_FOUND');
    }
    const variant = product.variants.find((v) => v._id.toString() === reqItem.variantId);
    if (!variant) {
      throw Errors.notFound('Product variant', 'VARIANT_NOT_FOUND');
    }

    const unitPrice = Math.max(0, product.price + (variant.priceAdjustment ?? 0));

    reservationItems.push({
      productId: product._id,
      variantId: variant._id,
      quantity: reqItem.quantity,
      productName: product.name,
      sku: variant.sku,
    });

    lineInputs.push({
      productId: product._id,
      variantId: variant._id,
      productName: product.name,
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      image: product.images[0],
      unitPrice,
      discountPercent: product.discountPercent,
      quantity: reqItem.quantity,
    });
  }

  // Atomically reserve stock in MongoDB
  await reserveInventoryForItems(reservationItems);

  try {
    const pricing = calculateOrderPricing(
      lineInputs.map((l) => ({
        unitPrice: l.unitPrice,
        discountPercent: l.discountPercent,
        quantity: l.quantity,
      }))
    );

    const orderItems: IOrderItem[] = lineInputs.map((line, index) => ({
      ...line,
      lineSubtotal: pricing.lines[index].lineSubtotal,
      lineDiscount: pricing.lines[index].lineDiscount,
    }));

    const reservationExpiresAt = new Date(Date.now() + env.reservationTtlMinutes * 60_000);

    const order = await Order.create({
      orderNumber: generateOrderNumber(),
      userId: userObjId,
      items: orderItems,
      pricing: {
        subtotal: pricing.subtotal,
        discount: pricing.discount,
        tax: pricing.tax,
        shipping: pricing.shipping,
        total: pricing.total,
      },
      shippingAddress: input.shippingAddress,
      status: 'PENDING',
      stateHistory: [
        {
          from: null,
          to: 'PENDING',
          reason: 'Order created and inventory reserved',
          actorId: input.userId,
          at: new Date(),
        },
      ],
      reservationExpiresAt,
      inventoryReleased: false,
      paymentInfo: {
        provider: 'MOCK_STRIPE',
        status: 'NONE',
      },
      idempotencyKey: input.idempotencyKey,
    });

    if (input.clearCart !== false && usedCartId) {
      await Cart.updateOne(
        { _id: usedCartId },
        { $set: { items: [], isAbandoned: false, lastActivityAt: new Date() } }
      );
    }

    dispatchOrderWhatsApp(order);
    return order;
  } catch (err) {
    // Roll back reserved inventory if order persistence fails
    for (const item of reservationItems) {
      await Product.updateOne(
        {
          _id: item.productId,
          'variants._id': item.variantId,
        },
        {
          $inc: {
            'variants.$.stock': item.quantity,
            'variants.$.reservedStock': -item.quantity,
          },
        }
      );
    }
    throw err;
  }
}

export async function cancelOrder(
  orderId: string,
  actorId: string,
  isAdmin: boolean,
  reason = 'Cancelled by user'
): Promise<IOrder> {
  const order = await Order.findById(orderId);
  if (!order) {
    throw Errors.notFound('Order', 'ORDER_NOT_FOUND');
  }
  if (!isAdmin && order.userId.toString() !== actorId) {
    throw Errors.forbidden('You can only cancel your own orders');
  }

  assertValidTransition(order.status, 'CANCELLED');

  const previousStatus = order.status;
  order.status = 'CANCELLED';
  order.stateHistory.push({
    from: previousStatus,
    to: 'CANCELLED',
    reason,
    actorId,
    at: new Date(),
  });

  if (['PENDING', 'PAYMENT_PROCESSING'].includes(previousStatus)) {
    await releaseOrderInventory(order._id);
  } else if (previousStatus === 'PAID' || previousStatus === 'PROCESSING') {
    // Order was already paid & committed; restore stock on cancellation
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, inventoryReleased: false },
      { $set: { inventoryReleased: true } }
    );
    if (claimed) {
      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId, 'variants._id': item.variantId },
          { $inc: { 'variants.$.stock': item.quantity } }
        );
      }
      order.inventoryReleased = true;
    }
  }

  await order.save();
  dispatchOrderWhatsApp(order);
  return order;
}

export async function transitionOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  actorId: string,
  reason?: string
): Promise<IOrder> {
  const order = await Order.findById(orderId);
  if (!order) {
    throw Errors.notFound('Order', 'ORDER_NOT_FOUND');
  }

  assertValidTransition(order.status, nextStatus);

  const prevStatus = order.status;
  order.status = nextStatus;
  order.stateHistory.push({
    from: prevStatus,
    to: nextStatus,
    reason: reason ?? `Transitioned to ${nextStatus}`,
    actorId,
    at: new Date(),
  });

  if (nextStatus === 'REFUNDED') {
    order.paymentInfo.status = 'REFUNDED';
    if (!order.inventoryReleased) {
      order.inventoryReleased = true;
      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId, 'variants._id': item.variantId },
          { $inc: { 'variants.$.stock': item.quantity } }
        );
      }
    }
  } else if (nextStatus === 'CANCELLED') {
    await releaseOrderInventory(order._id);
  }

  await order.save();
  dispatchOrderWhatsApp(order);
  return order;
}
