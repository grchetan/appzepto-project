import { env } from './env';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  meta?: Record<string, unknown>;
}

const formatLog = (level: LogLevel, message: string, meta?: Record<string, unknown>): string => {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  };
  return JSON.stringify(entry);
};

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    if (env.nodeEnv !== 'test') {
      console.log(formatLog('info', message, meta));
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    if (env.nodeEnv !== 'test') {
      console.warn(formatLog('warn', message, meta));
    }
  },
  error(message: string, meta?: Record<string, unknown>): void {
    if (env.nodeEnv !== 'test') {
      console.error(formatLog('error', message, meta));
    }
  },
  debug(message: string, meta?: Record<string, unknown>): void {
    if (env.nodeEnv === 'development') {
      console.debug(formatLog('debug', message, meta));
    }
  },
};
