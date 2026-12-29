import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import * as helmetModule from 'helmet';
import { getLogger, type AppLogger } from '@/common/logger.js';
import type { AppConfig } from '@/config/env.js';
import { createErrorHandler } from '@/middleware/errorHandler.js';
import { notFoundHandler } from '@/middleware/notFoundHandler.js';
import { createRequestContextMiddleware } from '@/middleware/requestContext.js';
import type { LoginRateLimiter } from '@/modules/auth/auth.middleware.js';
import type { DatabaseReadinessResult } from '@/routes/health.routes.js';
import { registerRoutes } from '@/routes/index.js';

export interface CreateAppOptions {
  config: AppConfig;
  logger?: AppLogger;
  checkDatabaseReadiness?: () => Promise<DatabaseReadinessResult>;
  loginRateLimiter?: LoginRateLimiter;
}

type HelmetFactory = () => RequestHandler;

function resolveHelmetFactory(): HelmetFactory {
  const mod: unknown = helmetModule;
  if (typeof mod === 'function') {
    return mod as HelmetFactory;
  }
  if (typeof mod === 'object' && mod !== null && 'default' in mod) {
    const candidate = (mod as { default?: unknown }).default;
    if (typeof candidate === 'function') {
      return candidate as HelmetFactory;
    }
  }
  throw new Error('Unable to initialize helmet middleware');
}

/**
 * Constructs and configures the Express application without binding a network port.
 * Importable directly by automated tests and serverless runtimes.
 */
export function createApp(options: CreateAppOptions): Express {
  const { config } = options;
  const logger = options.logger ?? getLogger();
  const helmet = resolveHelmetFactory();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(createRequestContextMiddleware(logger));

  registerRoutes(app, {
    config,
    checkDatabaseReadiness: options.checkDatabaseReadiness,
    loginRateLimiter: options.loginRateLimiter,
  });

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger, config.isProduction));

  return app;
}
