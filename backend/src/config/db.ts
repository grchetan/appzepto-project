import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

let memoryServer: { stop: () => Promise<boolean | void>; getUri: () => string } | null = null;

export async function connectDatabase(customUri?: string): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  let uri = customUri ?? env.mongodbUri;

  if (!customUri && (env.useMemoryDb || process.env.USE_MEMORY_DB === 'true')) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const server = await MongoMemoryServer.create();
    memoryServer = server;
    uri = server.getUri();
    logger.warn('Running with in-memory MongoDB server (USE_MEMORY_DB=true)', { uri });
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 25,
  });

  logger.info('Connected to MongoDB', {
    host: mongoose.connection.host,
    dbName: mongoose.connection.name,
  });
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function isMemoryDbActive(): boolean {
  return memoryServer !== null;
}
