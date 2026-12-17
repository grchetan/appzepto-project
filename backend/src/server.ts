import { createApp } from './app';
import { connectDatabase, disconnectDatabase, isMemoryDbActive } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { queueManager } from './jobs/queueManager';
import { seedDatabase } from './seed';

async function bootstrap() {
  try {
    await connectDatabase();
    await queueManager.init();

    // Auto-seed sample catalog and demo accounts if database is empty or running in memory mode
    if (isMemoryDbActive() || env.nodeEnv === 'development') {
      await seedDatabase();
    }

    const app = createApp();
    const server = app.listen(env.port, () => {
      logger.info(`Backend server listening on http://localhost:${env.port}`, {
        env: env.nodeEnv,
        memoryDb: isMemoryDbActive(),
      });
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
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
