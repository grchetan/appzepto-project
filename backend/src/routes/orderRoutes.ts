import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { idempotencyMiddleware } from '../middleware/idempotency';
import { checkoutRateLimiter } from '../middleware/security';
import { validateBody } from '../middleware/validate';
import { Order, OrderStatus } from '../models/Order';
import {
  cancelOrder,
  createOrderWithReservation,
  transitionOrderStatus,
} from '../services/orderService';
import { Errors } from '../utils/errors';

const router = Router();

const shippingAddressSchema = z.object({
  fullName: z.string().min(2).max(100),
  phone: z.string().min(6).max(30),
  line1: z.string().min(3).max(160),
  line2: z.string().max(160).optional(),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  postalCode: z.string().min(3).max(20),
  country: z.string().min(2).max(80).default('US'),
});

const createOrderSchema = z.object({
  shippingAddress: shippingAddressSchema,
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .optional(),
  clearCart: z.boolean().optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum([
    'PENDING',
    'PAYMENT_PROCESSING',
    'PAID',
    'PROCESSING',
    'SHIPPED',
    'DELIVERED',
    'PAYMENT_FAILED',
    'CANCELLED',
    'REFUNDED',
  ]),
  reason: z.string().max(240).optional(),
});

router.post(
  '/',
  requireAuth,
  checkoutRateLimiter,
  idempotencyMiddleware('orders:create'),
  validateBody(createOrderSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await createOrderWithReservation({
        userId: req.user!.id,
        shippingAddress: req.body.shippingAddress,
        items: req.body.items,
        clearCart: req.body.clearCart,
        idempotencyKey: req.header('idempotency-key')?.trim(),
      });

      res.status(201).json({ success: true, data: { order } });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const filter: Record<string, unknown> = {};
    if (req.user!.role !== 'ADMIN' || req.query.mine === 'true') {
      filter.userId = req.user!.id;
    }
    if (status) {
      filter.status = status;
    }

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        orders,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      throw Errors.notFound('Order');
    }
    if (req.user!.role !== 'ADMIN' && order.userId.toString() !== req.user!.id) {
      throw Errors.forbidden('You do not have permission to view this order');
    }
    res.json({ success: true, data: { order } });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/cancel',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Cancelled by customer';
      const order = await cancelOrder(
        String(req.params.id),
        req.user!.id,
        req.user!.role === 'ADMIN',
        reason
      );
      res.json({ success: true, data: { order } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(statusUpdateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await transitionOrderStatus(
        String(req.params.id),
        req.body.status as OrderStatus,
        req.user!.id,
        req.body.reason
      );
      res.json({ success: true, data: { order } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
