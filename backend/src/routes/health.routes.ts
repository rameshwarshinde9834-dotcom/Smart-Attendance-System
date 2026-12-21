import { Router } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { ServiceUnavailableError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import type { AppConfig } from '@/config/env.js';
import {
  type DatabaseConnectionState,
  getDatabaseStatus,
  pingDatabase,
} from '@/database/connection.js';

export interface DatabaseReadinessResult {
  ready: boolean;
  state: DatabaseConnectionState;
  responsive: boolean;
}

export interface HealthRouterOptions {
  config: AppConfig;
  checkDatabaseReadiness?: () => Promise<DatabaseReadinessResult>;
}

async function defaultDatabaseReadinessCheck(): Promise<DatabaseReadinessResult> {
  const status = getDatabaseStatus();
  if (!status.isConnected) {
    return {
      ready: false,
      state: status.state,
      responsive: false,
    };
  }

  const responsive = await pingDatabase();
  return {
    ready: responsive,
    state: status.state,
    responsive,
  };
}

/**
 * Foundation health and readiness endpoints.
 * - GET /health: process liveness probe
 * - GET /health/ready: dependency readiness probe (verifies database connectivity)
 */
export function createHealthRouter(options: HealthRouterOptions): Router {
  const router = Router();
  const checkReadiness = options.checkDatabaseReadiness ?? defaultDatabaseReadinessCheck;

  router.get('/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: options.config.appName,
      environment: options.config.nodeEnv,
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    });
  });

  router.get(
    '/health/ready',
    asyncHandler(async (_req, res) => {
      const database = await checkReadiness();

      if (!database.ready) {
        throw new ServiceUnavailableError('Service is not ready', {
          status: 'unavailable',
          database,
        });
      }

      sendSuccess(res, {
        status: 'ready',
        service: options.config.appName,
        database,
      });
    }),
  );

  return router;
}
