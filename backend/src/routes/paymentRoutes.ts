import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { idempotencyMiddleware } from '../middleware/idempotency';
import { checkoutRateLimiter } from '../middleware/security';
import { validateBody } from '../middleware/validate';
import { processPayment, SimulatedOutcome } from '../services/paymentService';

const router = Router();

const paymentSchema = z.object({
  orderId: z.string().min(1),
  simulateOutcome: z.enum(['SUCCESS', 'FAILED', 'TIMEOUT']).default('SUCCESS'),
  paymentMethod: z.enum(['UPI', 'CARD', 'NETBANKING']).default('CARD'),
});

router.post(
  '/',
  requireAuth,
  checkoutRateLimiter,
  idempotencyMiddleware('payments:process'),
  validateBody(paymentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await processPayment({
        orderId: req.body.orderId,
        userId: req.user!.id,
        isAdmin: req.user!.role === 'ADMIN',
        simulateOutcome: req.body.simulateOutcome as SimulatedOutcome,
        paymentMethod: req.body.paymentMethod,
      });

      if (result.outcome === 'TIMEOUT') {
        res.status(504).json({
          success: false,
          error: {
            code: 'PAYMENT_TIMEOUT',
            message:
              'Payment provider timed out; order remains in PAYMENT_PROCESSING awaiting webhook confirmation.',
          },
          data: {
            order: result.order,
            transactionId: result.transactionId,
            outcome: result.outcome,
          },
        });
        return;
      }

      if (result.outcome === 'FAILED') {
        res.status(402).json({
          success: false,
          error: {
            code: 'PAYMENT_FAILED',
            message: 'Payment was declined by the mock provider; reserved inventory has been released.',
          },
          data: {
            order: result.order,
            transactionId: result.transactionId,
            outcome: result.outcome,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: {
          order: result.order,
          transactionId: result.transactionId,
          outcome: result.outcome,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
