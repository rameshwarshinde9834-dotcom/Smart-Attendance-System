import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import mongoose from 'mongoose';
import { createApp } from '@/app.js';
import { createLogger, setLogger, type AppLogger } from '@/common/logger.js';
import { loadConfig, type AppConfig } from '@/config/env.js';
import { connectDatabase } from '@/database/connection.js';

let cachedApp: Express | null = null;
let cachedConfig: AppConfig | null = null;
let cachedLogger: AppLogger | null = null;
let connectPromise: Promise<void> | null = null;

function getRuntime(): { app: Express; config: AppConfig; logger: AppLogger } {
  if (!cachedApp || !cachedConfig || !cachedLogger) {
    cachedConfig = loadConfig();
    cachedLogger = createLogger({
      level: cachedConfig.logLevel,
      serviceName: cachedConfig.appName,
      environment: cachedConfig.nodeEnv,
    });
    setLogger(cachedLogger);
    cachedApp = createApp({ config: cachedConfig, logger: cachedLogger });
  }

  return { app: cachedApp, config: cachedConfig, logger: cachedLogger };
}

async function ensureDatabaseConnected(config: AppConfig, logger: AppLogger): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (!connectPromise) {
    connectPromise = connectDatabase(config, logger).catch((err) => {
      connectPromise = null;
      throw err;
    });
  }
  await connectPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { app, config, logger } = getRuntime();
  if (mongoose.connection.readyState !== 1) {
    await ensureDatabaseConnected(config, logger);
  }
  app(req, res);
}
