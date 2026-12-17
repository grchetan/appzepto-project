import { Types } from 'mongoose';
import { IOrderItem, Order } from '../models/Order';
import { Product } from '../models/Product';
import { catalogCache } from '../utils/cache';
import { Errors } from '../utils/errors';

export interface ReservationItem {
  productId: Types.ObjectId | string;
  variantId: Types.ObjectId | string;
  quantity: number;
  productName?: string;
  sku?: string;
}

/**
 * Atomically reserves inventory for all items in an order.
 * Uses MongoDB `$elemMatch` + `$gte` conditional `findOneAndUpdate` so stock can
 * never go negative under concurrent load. If any later item lacks stock,
 * previously reserved items are rolled back via compensating updates.
 */
export async function reserveInventoryForItems(items: ReservationItem[]): Promise<void> {
  // Deterministic ordering by variantId avoids contention cycles
  const sorted = [...items].sort((a, b) =>
    String(a.variantId).localeCompare(String(b.variantId))
  );

  const reservedSoFar: ReservationItem[] = [];

  for (const item of sorted) {
    const productObjId = new Types.ObjectId(String(item.productId));
    const variantObjId = new Types.ObjectId(String(item.variantId));

    const updated = await Product.findOneAndUpdate(
      {
        _id: productObjId,
        isActive: true,
        variants: {
          $elemMatch: {
            _id: variantObjId,
            stock: { $gte: item.quantity },
          },
        },
      },
      {
        $inc: {
          'variants.$.stock': -item.quantity,
          'variants.$.reservedStock': item.quantity,
        },
      },
      { new: true }
    );

    if (!updated) {
      // Compensate any items reserved earlier in this batch
      for (const prev of reservedSoFar) {
        await Product.updateOne(
          {
            _id: new Types.ObjectId(String(prev.productId)),
            'variants._id': new Types.ObjectId(String(prev.variantId)),
          },
          {
            $inc: {
              'variants.$.stock': prev.quantity,
              'variants.$.reservedStock': -prev.quantity,
            },
          }
        );
      }
      catalogCache.invalidatePrefix('products:');
      throw Errors.conflict(
        `Insufficient stock for ${item.productName ?? item.sku ?? 'selected variant'}`,
        'INSUFFICIENT_STOCK',
        { productId: item.productId, variantId: item.variantId, requested: item.quantity }
      );
    }

    reservedSoFar.push(item);
  }

  catalogCache.invalidatePrefix('products:');
}

/**
 * Releases previously reserved inventory back to available stock.
 * Atomically flips `inventoryReleased` on the Order document first so concurrent
 * cancellation / expiry / webhook events can never double-restore stock.
 */
export async function releaseOrderInventory(orderId: Types.ObjectId | string): Promise<boolean> {
  const claimed = await Order.findOneAndUpdate(
    { _id: orderId, inventoryReleased: false },
    { $set: { inventoryReleased: true } },
    { new: true }
  );

  if (!claimed) {
    return false;
  }

  for (const item of claimed.items) {
    await Product.updateOne(
      {
        _id: item.productId,
        variants: {
          $elemMatch: {
            _id: item.variantId,
            reservedStock: { $gte: item.quantity },
          },
        },
      },
      {
        $inc: {
          'variants.$.stock': item.quantity,
          'variants.$.reservedStock': -item.quantity,
        },
      }
    );
  }

  catalogCache.invalidatePrefix('products:');
  return true;
}

/**
 * Finalizes reserved inventory upon successful payment confirmation.
 * Converts reservedStock into sold count (`totalSold`).
 */
export async function commitOrderInventory(items: IOrderItem[]): Promise<void> {
  for (const item of items) {
    await Product.updateOne(
      {
        _id: item.productId,
        variants: {
          $elemMatch: {
            _id: item.variantId,
            reservedStock: { $gte: item.quantity },
          },
        },
      },
      {
        $inc: {
          'variants.$.reservedStock': -item.quantity,
          totalSold: item.quantity,
        },
      }
    );
  }
  catalogCache.invalidatePrefix('products:');
}
