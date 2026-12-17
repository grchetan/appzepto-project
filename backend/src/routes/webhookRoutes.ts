import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate';
import { processPaymentWebhook, verifyWebhookSignature } from '../services/paymentService';
import { Errors } from '../utils/errors';

const router = Router();

const webhookSchema = z.object({
  eventId: z.string().min(3).max(128),
  eventType: z.enum(['payment.succeeded', 'payment.failed']),
  orderId: z.string().min(1),
  transactionId: z.string().max(128).optional(),
  reason: z.string().max(240).optional(),
});

router.post(
  '/payment',
  validateBody(webhookSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const signature = req.header('x-webhook-signature');
      if (signature) {
        const raw = JSON.stringify(req.body);
        if (!verifyWebhookSignature(raw, signature)) {
          throw Errors.unauthorized('Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
        }
      }

      const result = await processPaymentWebhook(req.body);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
