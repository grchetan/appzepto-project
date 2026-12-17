import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Cart } from '../models/Cart';
import { JobLog, JobType } from '../models/JobLog';
import { Order } from '../models/Order';
import { User } from '../models/User';
import { releaseOrderInventory } from '../services/inventoryService';

interface QueueStatus {
  backend: 'bullmq' | 'in-memory';
  redisConnected: boolean;
}

const QUEUE_NAME = 'aether-commerce-jobs';

class QueueManager {
  private redisConnection: IORedis | null = null;
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private sweepInterval: NodeJS.Timeout | null = null;
  private backend: 'bullmq' | 'in-memory' = 'in-memory';

  async init(): Promise<void> {
    if (env.nodeEnv === 'test' || !env.redisUrl) {
      this.backend = 'in-memory';
      if (env.nodeEnv !== 'test') {
        this.startPeriodicSweeper();
      }
      logger.info('Background job manager initialized in in-memory mode');
      return;
    }

    try {
      const conn = new IORedis(env.redisUrl, {
        maxRetriesPerRequest: null,
        connectTimeout: 2000,
        lazyConnect: true,
        retryStrategy: () => null,
      });

      // Prevent unhandled error event noise when Redis is offline
      conn.on('error', () => undefined);

      await conn.connect();
      await conn.ping();

      this.redisConnection = conn;
      this.queue = new Queue(QUEUE_NAME, { connection: conn });

      this.worker = new Worker(
        QUEUE_NAME,
        async (job) => {
          await this.executeJob(job.name as JobType, job.data as Record<string, unknown>);
        },
        { connection: conn }
      );

      this.worker.on('failed', (job, err) => {
        logger.error('BullMQ job failed', { jobName: job?.name, error: err.message });
      });

      // Schedule recurring maintenance jobs in BullMQ
      await this.queue.add(
        'RELEASE_EXPIRED_RESERVATION',
        {},
        { repeat: { every: 60_000 }, removeOnComplete: 50, removeOnFail: 20 }
      );
      await this.queue.add(
        'ABANDONED_CART_CHECK',
        {},
        { repeat: { every: 120_000 }, removeOnComplete: 50, removeOnFail: 20 }
      );

      this.backend = 'bullmq';
      logger.info('Background job manager initialized with BullMQ + Redis');
    } catch (err) {
      logger.warn('Redis unavailable; falling back to in-memory background job runner', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (this.redisConnection) {
        this.redisConnection.disconnect();
        this.redisConnection = null;
      }
      this.backend = 'in-memory';
      this.startPeriodicSweeper();
    }
  }

  private startPeriodicSweeper(): void {
    if (this.sweepInterval) return;
    this.sweepInterval = setInterval(() => {
      void this.runExpiredReservationSweep();
      void this.runAbandonedCartSweep();
    }, 60_000);
    this.sweepInterval.unref();
  }

  async shutdown(): Promise<void> {
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
    if (this.redisConnection) {
      await this.redisConnection.quit();
      this.redisConnection = null;
    }
  }

  getStatus(): QueueStatus {
    return {
      backend: this.backend,
      redisConnected: this.backend === 'bullmq' && this.redisConnection?.status === 'ready',
    };
  }

  async enqueueOrderConfirmationEmail(orderId: string): Promise<void> {
    if (this.backend === 'bullmq' && this.queue) {
      await this.queue.add(
        'ORDER_CONFIRMATION_EMAIL',
        { orderId },
        { attempts: 3, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: 100 }
      );
      return;
    }

    // Execute asynchronously in in-memory mode (immediate in tests if awaited directly via helper)
    setImmediate(() => {
      void this.executeJob('ORDER_CONFIRMATION_EMAIL', { orderId });
    });
  }

  async executeJob(jobType: JobType, data: Record<string, unknown>): Promise<unknown> {
    switch (jobType) {
      case 'ORDER_CONFIRMATION_EMAIL':
        return this.processOrderConfirmationEmail(String(data.orderId));
      case 'RELEASE_EXPIRED_RESERVATION':
        return this.runExpiredReservationSweep();
      case 'ABANDONED_CART_CHECK':
        return this.runAbandonedCartSweep();
    }
  }

  async processOrderConfirmationEmail(orderId: string): Promise<{ sent: boolean; email?: string }> {
    const order = await Order.findById(orderId).lean();
    if (!order) return { sent: false };
    const user = await User.findById(order.userId).select('email name').lean();
    if (!user) return { sent: false };

    await JobLog.create({
      jobType: 'ORDER_CONFIRMATION_EMAIL',
      queueBackend: this.backend,
      referenceId: order.orderNumber,
      status: 'COMPLETED',
      details: {
        to: user.email,
        customerName: user.name,
        orderNumber: order.orderNumber,
        total: order.pricing.total,
        subject: `Order Confirmed — ${order.orderNumber}`,
      },
    });

    logger.info('Simulated order confirmation email dispatched', {
      orderNumber: order.orderNumber,
      to: user.email,
    });

    return { sent: true, email: user.email };
  }

  async runExpiredReservationSweep(now = new Date()): Promise<{ releasedCount: number; orderIds: string[] }> {
    const expiredOrders = await Order.find({
      status: { $in: ['PENDING', 'PAYMENT_PROCESSING'] },
      inventoryReleased: false,
      reservationExpiresAt: { $lte: now },
    });

    const releasedOrderIds: string[] = [];

    for (const order of expiredOrders) {
      const released = await releaseOrderInventory(order._id);
      if (!released) continue;

      const prevStatus = order.status;
      order.status = 'CANCELLED';
      order.stateHistory.push({
        from: prevStatus,
        to: 'CANCELLED',
        reason: 'Inventory reservation expired automatically',
        actorId: 'SYSTEM_JOB',
        at: new Date(),
      });
      if (order.paymentInfo.status === 'PENDING') {
        order.paymentInfo.status = 'TIMEOUT';
        order.paymentInfo.failureReason = 'Reservation window expired before payment completion';
      }
      await order.save();

      releasedOrderIds.push(order._id.toString());

      await JobLog.create({
        jobType: 'RELEASE_EXPIRED_RESERVATION',
        queueBackend: this.backend,
        referenceId: order.orderNumber,
        status: 'COMPLETED',
        details: {
          orderId: order._id.toString(),
          previousStatus: prevStatus,
          itemsReleased: order.items.length,
        },
      });
    }

    return { releasedCount: releasedOrderIds.length, orderIds: releasedOrderIds };
  }

  async runAbandonedCartSweep(
    cutoffDate = new Date(Date.now() - env.abandonedCartMinutes * 60_000)
  ): Promise<{ abandonedCount: number; cartIds: string[] }> {
    const staleCarts = await Cart.find({
      isAbandoned: false,
      'items.0': { $exists: true },
      lastActivityAt: { $lte: cutoffDate },
    });

    const abandonedIds: string[] = [];

    for (const cart of staleCarts) {
      cart.isAbandoned = true;
      cart.abandonedNotifiedAt = new Date();
      await cart.save();
      abandonedIds.push(cart._id.toString());

      await JobLog.create({
        jobType: 'ABANDONED_CART_CHECK',
        queueBackend: this.backend,
        referenceId: cart._id.toString(),
        status: 'COMPLETED',
        details: {
          userId: cart.userId?.toString() ?? null,
          guestSessionId: cart.guestSessionId ?? null,
          itemCount: cart.items.length,
          lastActivityAt: cart.lastActivityAt,
        },
      });
    }

    return { abandonedCount: abandonedIds.length, cartIds: abandonedIds };
  }
}

export const queueManager = new QueueManager();
