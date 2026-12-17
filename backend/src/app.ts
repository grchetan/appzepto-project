import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from './config/env';
import { logger } from './config/logger';
import { queueManager } from './jobs/queueManager';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import {
  csrfProtectionMiddleware,
  generalRateLimiter,
  helmetMiddleware,
  sanitizeRequestMiddleware,
} from './middleware/security';
import adminRoutes from './routes/adminRoutes';
import authRoutes from './routes/authRoutes';
import cartRoutes from './routes/cartRoutes';
import orderRoutes from './routes/orderRoutes';
import paymentRoutes from './routes/paymentRoutes';
import productRoutes from './routes/productRoutes';
import webhookRoutes from './routes/webhookRoutes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmetMiddleware);
  app.use(
    cors({
      origin: env.clientUrl.split(',').map((s) => s.trim()),
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'X-Idempotent-Replay', 'X-Cache'],
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeRequestMiddleware);
  app.use(csrfProtectionMiddleware);
  app.use(generalRateLimiter);

  // Structured observability request logging
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.info('HTTP request completed', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
        userId: req.user?.id,
      });
    });
    next();
  });

  app.get('/', (_req: Request, res: Response) => {
    res.json({
      success: true,
      message: 'AETHER // ATELIER API is running',
      health: '/api/health',
      products: '/api/products',
      frontendUrl: env.clientUrl,
    });
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const queue = queueManager.getStatus();
    res.status(dbConnected ? 200 : 503).json({
      success: dbConnected,
      data: {
        status: dbConnected ? 'healthy' : 'degraded',
        mongodb: dbConnected ? 'connected' : 'disconnected',
        queue,
        uptimeSeconds: Math.round(process.uptime()),
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
