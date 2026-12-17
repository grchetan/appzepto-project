import { createApp } from './app';
import { connectDatabase, disconnectDatabase, isMemoryDbActive } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { queueManager } from './jobs/queueManager';
import { seedDatabase } from './seed';
import { baileysManager } from './services/baileysManager';

async function bootstrap() {
  try {
    await connectDatabase();
    await queueManager.init();

    // Auto-seed sample catalog and demo accounts if database is empty or running in memory mode
    if (isMemoryDbActive() || env.nodeEnv === 'development') {
      await seedDatabase();
    }

    // Auto-restore WhatsApp QR session from MongoDB if previously scanned
    if (await baileysManager.hasSavedSession()) {
      void baileysManager.start(false);
    }

    const app = createApp();
    let keepAliveTimer: NodeJS.Timeout | null = null;

    const server = app.listen(env.port, () => {
      logger.info(`Backend server listening on http://localhost:${env.port}`, {
        env: env.nodeEnv,
        memoryDb: isMemoryDbActive(),
        whatsappProvider: env.whatsapp.provider,
      });

      if (env.keepAliveUrl) {
        keepAliveTimer = setInterval(() => {
          fetch(env.keepAliveUrl)
            .then((r) => logger.debug('Keep-alive ping sent', { status: r.status }))
            .catch((e) =>
              logger.warn('Keep-alive ping failed', {
                error: e instanceof Error ? e.message : String(e),
              })
            );
        }, 14 * 60 * 1000);
        keepAliveTimer.unref();
      }
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      if (keepAliveTimer) clearInterval(keepAliveTimer);
      server.close(async () => {
        await queueManager.shutdown();
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (err) {
    logger.error('Failed to start backend server', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }
}

void bootstrap();
