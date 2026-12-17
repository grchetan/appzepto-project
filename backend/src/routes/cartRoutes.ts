import { Router, Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { calculateOrderPricing } from '../domain/pricing';
import { optionalAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { Cart, ICart } from '../models/Cart';
import { Product } from '../models/Product';
import { Errors } from '../utils/errors';

const router = Router();

const addItemSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
});

const updateItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

function resolveCartFilter(req: Request): { userId?: string; guestSessionId?: string } {
  if (req.user) {
    return { userId: req.user.id };
  }
  const guestId = req.header('x-guest-session')?.trim();
  if (!guestId || guestId.length < 6 || guestId.length > 128) {
    throw Errors.unauthorized(
      'Sign in or provide a valid X-Guest-Session header to manage your cart'
    );
  }
  return { guestSessionId: guestId };
}

async function getOrCreateCart(filter: { userId?: string; guestSessionId?: string }): Promise<ICart> {
  let cart = await Cart.findOne(filter);
  if (!cart) {
    cart = await Cart.create({ ...filter, items: [], lastActivityAt: new Date() });
  }
  return cart;
}

async function formatCartResponse(cart: ICart) {
  const productIds = Array.from(new Set(cart.items.map((i) => i.productId.toString())));
  const products = await Product.find({ _id: { $in: productIds }, isActive: true }).lean();
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  const detailedItems = [];
  const priceInputs = [];

  for (const item of cart.items) {
    const product = productMap.get(item.productId.toString());
    if (!product) continue;
    const variant = product.variants.find((v) => v._id.toString() === item.variantId.toString());
    if (!variant) continue;

    const unitPrice = Math.max(0, product.price + (variant.priceAdjustment ?? 0));
    priceInputs.push({
      unitPrice,
      discountPercent: product.discountPercent,
      quantity: item.quantity,
    });

    const lineSubtotal = Math.round(unitPrice * item.quantity * 100) / 100;
    const lineDiscount =
      Math.round(lineSubtotal * (product.discountPercent / 100) * 100) / 100;

    detailedItems.push({
      _id: item._id,
      productId: product._id,
      variantId: variant._id,
      productName: product.name,
      slug: product.slug,
      image: product.images[0] ?? null,
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      colorHex: variant.colorHex,
      unitPrice,
      discountPercent: product.discountPercent,
      availableStock: variant.stock,
      quantity: item.quantity,
      lineSubtotal,
      lineDiscount,
      lineNet: Math.round((lineSubtotal - lineDiscount) * 100) / 100,
    });
  }

  const summary = calculateOrderPricing(priceInputs);

  return {
    cartId: cart._id,
    items: detailedItems,
    itemCount: detailedItems.reduce((sum, i) => sum + i.quantity, 0),
    summary: {
      subtotal: summary.subtotal,
      discount: summary.discount,
      tax: summary.tax,
      shipping: summary.shipping,
      total: summary.total,
    },
    isAbandoned: cart.isAbandoned,
    lastActivityAt: cart.lastActivityAt,
  };
}

router.get('/', optionalAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filter = resolveCartFilter(req);
    const cart = await getOrCreateCart(filter);
    const formatted = await formatCartResponse(cart);
    res.json({ success: true, data: formatted });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/items',
  optionalAuth,
  validateBody(addItemSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const filter = resolveCartFilter(req);
      const { productId, variantId, quantity } = req.body;

      if (!Types.ObjectId.isValid(productId) || !Types.ObjectId.isValid(variantId)) {
        throw Errors.badRequest('Invalid productId or variantId');
      }

      const product = await Product.findOne({ _id: productId, isActive: true }).lean();
      if (!product) throw Errors.notFound('Product');

      const variant = product.variants.find((v) => v._id.toString() === variantId);
      if (!variant) throw Errors.notFound('Product variant');

      const cart = await getOrCreateCart(filter);
      const existing = cart.items.find(
        (i) => i.productId.toString() === productId && i.variantId.toString() === variantId
      );

      const desiredQty = (existing ? existing.quantity : 0) + quantity;
      if (desiredQty > variant.stock) {
        throw Errors.conflict(
          `Only ${variant.stock} units available for ${product.name} (${variant.size} / ${variant.color})`,
          'INSUFFICIENT_STOCK'
        );
      }

      if (existing) {
        existing.quantity = desiredQty;
      } else {
        cart.items.push({
          _id: new Types.ObjectId(),
          productId: new Types.ObjectId(productId),
          variantId: new Types.ObjectId(variantId),
          quantity,
          addedAt: new Date(),
        });
      }

      cart.lastActivityAt = new Date();
      cart.isAbandoned = false;
      await cart.save();

      const formatted = await formatCartResponse(cart);
      res.status(201).json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/items/:id',
  optionalAuth,
  validateBody(updateItemSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const filter = resolveCartFilter(req);
      const cart = await getOrCreateCart(filter);

      const itemIndex = cart.items.findIndex(
        (i) => i._id.toString() === req.params.id || i.variantId.toString() === req.params.id
      );
      if (itemIndex === -1) {
        throw Errors.notFound('Cart item');
      }

      const { quantity } = req.body;
      if (quantity === 0) {
        cart.items.splice(itemIndex, 1);
      } else {
        const targetItem = cart.items[itemIndex];
        const product = await Product.findById(targetItem.productId).lean();
        const variant = product?.variants.find(
          (v) => v._id.toString() === targetItem.variantId.toString()
        );
        if (!variant || quantity > variant.stock) {
          throw Errors.conflict(
            `Only ${variant?.stock ?? 0} units currently available`,
            'INSUFFICIENT_STOCK'
          );
        }
        targetItem.quantity = quantity;
      }

      cart.lastActivityAt = new Date();
      cart.isAbandoned = false;
      await cart.save();

      const formatted = await formatCartResponse(cart);
      res.json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/items/:id',
  optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const filter = resolveCartFilter(req);
      const cart = await getOrCreateCart(filter);

      const beforeLen = cart.items.length;
      cart.items = cart.items.filter(
        (i) => i._id.toString() !== req.params.id && i.variantId.toString() !== req.params.id
      );

      if (cart.items.length === beforeLen) {
        throw Errors.notFound('Cart item');
      }

      cart.lastActivityAt = new Date();
      cart.isAbandoned = false;
      await cart.save();

      const formatted = await formatCartResponse(cart);
      res.json({ success: true, data: formatted });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
