import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { queueManager } from '../jobs/queueManager';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { JobLog } from '../models/JobLog';
import { Order } from '../models/Order';
import { Product } from '../models/Product';
import { env } from '../config/env';
import { baileysManager } from '../services/baileysManager';
import { sendWhatsAppMessage } from '../services/whatsappService';
import { catalogCache } from '../utils/cache';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/dashboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const fromStr = typeof req.query.from === 'string' ? req.query.from : '';
    const toStr = typeof req.query.to === 'string' ? req.query.to : '';
    const orderSearch = typeof req.query.orderSearch === 'string' ? req.query.orderSearch.trim() : '';
    const productSearch =
      typeof req.query.productSearch === 'string' ? req.query.productSearch.trim() : '';
    const lowStockThreshold = Math.max(1, Number(req.query.lowStockThreshold ?? 5) || 5);

    const dateFilter: Record<string, Date> = {};
    if (fromStr) {
      const d = new Date(fromStr);
      if (!Number.isNaN(d.getTime())) dateFilter.$gte = d;
    }
    if (toStr) {
      const d = new Date(toStr);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        dateFilter.$lte = d;
      }
    }

    const orderBaseFilter: Record<string, unknown> = {};
    if (Object.keys(dateFilter).length > 0) {
      orderBaseFilter.createdAt = dateFilter;
    }

    const orderSearchFilter: Record<string, unknown> = { ...orderBaseFilter };
    if (orderSearch) {
      const escaped = orderSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      orderSearchFilter.$or = [
        { orderNumber: { $regex: escaped, $options: 'i' } },
        { status: { $regex: escaped, $options: 'i' } },
        { 'shippingAddress.fullName': { $regex: escaped, $options: 'i' } },
      ];
    }

    const productFilter: Record<string, unknown> = {};
    if (productSearch) {
      const escaped = productSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      productFilter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { sku: { $regex: escaped, $options: 'i' } },
        { category: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [
      totalOrders,
      pendingOrders,
      failedPayments,
      revenueAgg,
      salesSeries,
      orders,
      products,
      topProducts,
      recentJobLogs,
    ] = await Promise.all([
      Order.countDocuments(orderBaseFilter),
      Order.countDocuments({
        ...orderBaseFilter,
        status: { $in: ['PENDING', 'PAYMENT_PROCESSING'] },
      }),
      Order.countDocuments({
        ...orderBaseFilter,
        status: 'PAYMENT_FAILED',
      }),
      Order.aggregate([
        {
          $match: {
            ...orderBaseFilter,
            status: { $in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$pricing.total' },
            paidCount: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        {
          $match: {
            ...orderBaseFilter,
            status: { $in: ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'] },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            revenue: { $sum: '$pricing.total' },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 30 },
      ]),
      Order.find(orderSearchFilter)
        .populate('userId', 'name email phone')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Product.find(productFilter).sort({ createdAt: -1 }).limit(50).lean(),
      Product.find({ isActive: true }).sort({ totalSold: -1 }).limit(6).lean(),
      JobLog.find().sort({ createdAt: -1 }).limit(20).lean(),
    ]);

    const lowStockProducts = products
      .map((p) => ({
        _id: p._id,
        name: p.name,
        sku: p.sku,
        category: p.category,
        lowVariants: p.variants.filter((v) => v.stock <= lowStockThreshold),
      }))
      .filter((p) => p.lowVariants.length > 0);

    const revenue = revenueAgg[0]?.totalRevenue ?? 0;

    res.json({
      success: true,
      data: {
        metrics: {
          totalOrders,
          revenue: Math.round(revenue * 100) / 100,
          pendingOrders,
          failedPayments,
          lowStockCount: lowStockProducts.length,
        },
        salesAnalytics: salesSeries.map((s) => ({
          date: s._id,
          revenue: Math.round(s.revenue * 100) / 100,
          orders: s.orders,
        })),
        lowStockProducts,
        topProducts,
        orders,
        products,
        recentJobLogs,
        systemStatus: {
          queue: queueManager.getStatus(),
          cache: catalogCache.stats(),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

const runJobSchema = z.object({
  jobType: z.enum(['RELEASE_EXPIRED_RESERVATION', 'ABANDONED_CART_CHECK']),
});

router.post(
  '/jobs/run',
  validateBody(runJobSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await queueManager.executeJob(req.body.jobType, {});
      res.json({ success: true, data: { jobType: req.body.jobType, result } });
    } catch (err) {
      next(err);
    }
  }
);

const testWhatsAppSchema = z.object({
  phone: z.string().min(8).max(24),
  message: z.string().min(2).max(500).optional(),
});

router.get('/whatsapp/status', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      provider: env.whatsapp.provider,
      ...baileysManager.getSnapshot(),
    },
  });
});

router.post('/whatsapp/connect', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const reset = Boolean(req.body?.reset);
    const snapshot = await baileysManager.start(reset);
    res.json({
      success: true,
      data: {
        provider: env.whatsapp.provider,
        ...snapshot,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/whatsapp/disconnect', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await baileysManager.clearSession();
    res.json({
      success: true,
      data: {
        provider: env.whatsapp.provider,
        ...baileysManager.getSnapshot(),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/whatsapp/test',
  validateBody(testWhatsAppSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const text =
        req.body.message ??
        `*AETHER // ATELIER*\n✅ Live WhatsApp Test Successful!\nYour Render/Local Webhook & Notification engine is active.`;
      const result = await sendWhatsAppMessage(req.body.phone, text, `TEST-${Date.now()}`);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
