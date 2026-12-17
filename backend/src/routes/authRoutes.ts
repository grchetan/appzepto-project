import bcrypt from 'bcryptjs';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { clearAuthCookies, requireAuth, setAuthCookies, signAccessToken } from '../middleware/auth';
import { authRateLimiter } from '../middleware/security';
import { validateBody } from '../middleware/validate';
import { Cart } from '../models/Cart';
import { User } from '../models/User';
import { Errors } from '../utils/errors';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  phone: z.string().min(6).max(30).optional(),
  guestSessionId: z.string().max(128).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  guestSessionId: z.string().max(128).optional(),
});

const profileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().min(6).max(30).optional(),
});

const addressSchema = z.object({
  label: z.string().min(1).max(40),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(6).max(30),
  line1: z.string().min(3).max(160),
  line2: z.string().max(160).optional(),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  postalCode: z.string().min(3).max(20),
  country: z.string().min(2).max(80).default('US'),
  isDefault: z.boolean().optional(),
});

async function mergeGuestCartIntoUser(guestSessionId: string | undefined, userId: string): Promise<void> {
  if (!guestSessionId) return;
  const guestCart = await Cart.findOne({ guestSessionId });
  if (!guestCart || guestCart.items.length === 0) return;

  let userCart = await Cart.findOne({ userId });
  if (!userCart) {
    guestCart.userId = userId as unknown as typeof guestCart.userId;
    guestCart.guestSessionId = undefined;
    guestCart.lastActivityAt = new Date();
    guestCart.isAbandoned = false;
    await guestCart.save();
    return;
  }

  for (const gItem of guestCart.items) {
    const existing = userCart.items.find(
      (i) =>
        i.productId.toString() === gItem.productId.toString() &&
        i.variantId.toString() === gItem.variantId.toString()
    );
    if (existing) {
      existing.quantity = Math.min(50, existing.quantity + gItem.quantity);
    } else {
      userCart.items.push(gItem);
    }
  }
  userCart.lastActivityAt = new Date();
  userCart.isAbandoned = false;
  await userCart.save();
  await Cart.deleteOne({ _id: guestCart._id });
}

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, email, password, phone, guestSessionId } = req.body;
      const normalizedEmail = email.toLowerCase().trim();

      const existing = await User.findOne({ email: normalizedEmail }).lean();
      if (existing) {
        throw Errors.conflict('An account with this email already exists', 'EMAIL_IN_USE');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      // Role is ALWAYS CUSTOMER on public registration (prevents privilege escalation / mass assignment)
      const user = await User.create({
        name,
        email: normalizedEmail,
        passwordHash,
        phone,
        role: 'CUSTOMER',
      });

      await mergeGuestCartIntoUser(guestSessionId, user._id.toString());

      const token = signAccessToken({
        sub: user._id.toString(),
        role: user.role,
        email: user.email,
      });
      const csrfToken = setAuthCookies(res, token);

      res.status(201).json({
        success: true,
        data: {
          user: user.toJSON(),
          token,
          csrfToken,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password, guestSessionId } = req.body;
      const normalizedEmail = email.toLowerCase().trim();

      const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
      if (!user) {
        throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      }

      await mergeGuestCartIntoUser(guestSessionId, user._id.toString());

      const token = signAccessToken({
        sub: user._id.toString(),
        role: user.role,
        email: user.email,
      });
      const csrfToken = setAuthCookies(res, token);

      res.json({
        success: true,
        data: {
          user: user.toJSON(),
          token,
          csrfToken,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/logout', (_req: Request, res: Response) => {
  clearAuthCookies(res);
  res.json({ success: true, message: 'Logged out successfully' });
});

router.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await User.findById(req.user!.id);
    if (!user) throw Errors.notFound('User');
    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/profile',
  requireAuth,
  validateBody(profileSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updates: Record<string, unknown> = {};
      if (req.body.name !== undefined) updates.name = req.body.name;
      if (req.body.phone !== undefined) updates.phone = req.body.phone;

      const user = await User.findByIdAndUpdate(
        req.user!.id,
        { $set: updates },
        { new: true, runValidators: true }
      );
      if (!user) throw Errors.notFound('User');

      res.json({ success: true, data: { user } });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/addresses', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await User.findById(req.user!.id).select('addresses').lean();
    if (!user) throw Errors.notFound('User');
    res.json({ success: true, data: { addresses: user.addresses } });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/addresses',
  requireAuth,
  validateBody(addressSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await User.findById(req.user!.id);
      if (!user) throw Errors.notFound('User');

      const shouldBeDefault = Boolean(req.body.isDefault) || user.addresses.length === 0;
      if (shouldBeDefault) {
        for (const addr of user.addresses) {
          addr.isDefault = false;
        }
      }

      user.addresses.push({ ...req.body, isDefault: shouldBeDefault });
      await user.save();

      res.status(201).json({ success: true, data: { addresses: user.addresses } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/addresses/:addressId',
  requireAuth,
  validateBody(addressSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await User.findById(req.user!.id);
      if (!user) throw Errors.notFound('User');

      const addr = user.addresses.find((a) => a._id.toString() === req.params.addressId);
      if (!addr) throw Errors.notFound('Address');

      if (req.body.isDefault === true) {
        for (const a of user.addresses) {
          a.isDefault = false;
        }
      }

      Object.assign(addr, req.body);
      await user.save();

      res.json({ success: true, data: { addresses: user.addresses } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/addresses/:addressId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await User.findById(req.user!.id);
      if (!user) throw Errors.notFound('User');

      const index = user.addresses.findIndex((a) => a._id.toString() === req.params.addressId);
      if (index === -1) throw Errors.notFound('Address');

      const wasDefault = user.addresses[index].isDefault;
      user.addresses.splice(index, 1);
      if (wasDefault && user.addresses.length > 0) {
        user.addresses[0].isDefault = true;
      }
      await user.save();

      res.json({ success: true, data: { addresses: user.addresses } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
