import { Router, Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { Product } from '../models/Product';
import { catalogCache } from '../utils/cache';
import { Errors } from '../utils/errors';

const router = Router();

const variantInputSchema = z.object({
  _id: z.string().optional(),
  sku: z.string().min(2).max(60),
  size: z.string().min(1).max(30),
  color: z.string().min(1).max(40),
  colorHex: z.string().max(16).optional(),
  priceAdjustment: z.number().min(-1000).max(5000).default(0),
  stock: z.number().int().min(0).max(100_000),
});

const productCreateSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().min(5).max(2500),
  images: z.array(z.string().min(1)).max(8).default([]),
  category: z.string().min(2).max(60),
  price: z.number().positive().max(100_000),
  discountPercent: z.number().min(0).max(90).default(0),
  sku: z.string().min(2).max(60),
  isActive: z.boolean().default(true),
  variants: z.array(variantInputSchema).min(1),
});

const productUpdateSchema = productCreateSchema.partial();

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 12) || 12));
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const includeInactive = req.query.includeInactive === 'true';

    const cacheKey = `products:list:${page}:${limit}:${category}:${search}:${sort}:${includeInactive}`;
    const cached = catalogCache.get<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ success: true, data: cached });
      return;
    }

    const filter: Record<string, unknown> = {};
    if (!includeInactive) {
      filter.isActive = true;
    }
    if (category && category.toLowerCase() !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
        { category: { $regex: escaped, $options: 'i' } },
        { sku: { $regex: escaped, $options: 'i' } },
      ];
    }

    let sortObj: Record<string, 1 | -1> = { createdAt: -1 };
    if (sort === 'price_asc') sortObj = { price: 1 };
    else if (sort === 'price_desc') sortObj = { price: -1 };
    else if (sort === 'popular') sortObj = { totalSold: -1 };

    const [items, total, categories] = await Promise.all([
      Product.find(filter)
        .sort(sortObj)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
      Product.distinct('category', { isActive: true }),
    ]);

    const payload = {
      products: items,
      categories,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };

    catalogCache.set(cacheKey, payload, 20_000);
    res.setHeader('X-Cache', 'MISS');
    res.json({ success: true, data: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const cacheKey = `products:detail:${id}`;
    const cached = catalogCache.get<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ success: true, data: cached });
      return;
    }

    const query = Types.ObjectId.isValid(id) ? { _id: id } : { slug: id.toLowerCase() };
    const product = await Product.findOne(query).lean();
    if (!product) {
      throw Errors.notFound('Product');
    }

    const payload = { product };
    catalogCache.set(cacheKey, payload, 20_000);
    res.setHeader('X-Cache', 'MISS');
    res.json({ success: true, data: payload });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(productCreateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slugBase = slugify(req.body.name);
      const existingSlug = await Product.findOne({ slug: slugBase }).lean();
      const slug = existingSlug ? `${slugBase}-${Date.now().toString().slice(-4)}` : slugBase;

      const product = await Product.create({
        ...req.body,
        slug,
      });

      catalogCache.invalidatePrefix('products:');
      res.status(201).json({ success: true, data: { product } });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  validateBody(productUpdateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const product = await Product.findByIdAndUpdate(
        req.params.id,
        { $set: req.body },
        { new: true, runValidators: true }
      );
      if (!product) {
        throw Errors.notFound('Product');
      }

      catalogCache.invalidatePrefix('products:');
      res.json({ success: true, data: { product } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const product = await Product.findByIdAndDelete(req.params.id);
      if (!product) {
        throw Errors.notFound('Product');
      }

      catalogCache.invalidatePrefix('products:');
      res.json({ success: true, message: 'Product deleted successfully' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
