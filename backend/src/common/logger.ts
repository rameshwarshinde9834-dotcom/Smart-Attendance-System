import pino, { type Logger as PinoLogger } from 'pino';
import type { LogLevel, NodeEnv } from '@/config/env.js';

export type AppLogger = PinoLogger;

export interface LoggerOptions {
  level: LogLevel;
  serviceName: string;
  environment: NodeEnv;
}

const REDACTED_FIELDS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.sessionToken',
  '*.secret',
  '*.studentName',
  '*.students',
];

/**
 * Creates a structured Pino logger with sensitive-field redaction.
 */
export function createLogger(options: LoggerOptions): AppLogger {
  return pino({
    level: options.level,
    base: {
      service: options.serviceName,
      env: options.environment,
    },
    redact: {
      paths: REDACTED_FIELDS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

let defaultLogger: AppLogger = createLogger({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  serviceName: process.env.APP_NAME ?? 'smart-attendance-backend',
  environment:
    process.env.NODE_ENV === 'production'
      ? 'production'
      : process.env.NODE_ENV === 'test'
        ? 'test'
        : 'development',
});

export function setLogger(logger: AppLogger): void {
  defaultLogger = logger;
}

export function getLogger(): AppLogger {
  return defaultLogger;
}
