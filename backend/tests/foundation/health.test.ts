import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '@/app.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';

function createTestConfig() {
  return parseConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/smart_attendance_test',
  });
}

describe('Health and readiness endpoints', () => {
  it('returns 200 ok on GET /health and GET /api/v1/health with correlation ID', async () => {
    const config = createTestConfig();
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });
    const app = createApp({ config, logger });

    const rootResponse = await request(app).get('/health');
    expect(rootResponse.status).toBe(200);
    expect(rootResponse.headers['x-request-id']).toBeTruthy();
    expect(rootResponse.body).toMatchObject({
      success: true,
      data: {
        status: 'ok',
        service: 'smart-attendance-backend',
        environment: 'test',
      },
      meta: {
        requestId: rootResponse.headers['x-request-id'],
      },
    });
    expect(typeof rootResponse.body.data.uptimeSeconds).toBe('number');
    expect(typeof rootResponse.body.meta.timestamp).toBe('string');

    const apiResponse = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'req-custom-123');
    expect(apiResponse.status).toBe(200);
    expect(apiResponse.headers['x-request-id']).toBe('req-custom-123');
    expect(apiResponse.body.meta.requestId).toBe('req-custom-123');
  });

  it('returns 200 ready on GET /api/v1/health/ready when database check passes', async () => {
    const config = createTestConfig();
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });
    const app = createApp({
      config,
      logger,
      checkDatabaseReadiness: async () => ({
        ready: true,
        state: 'connected',
        responsive: true,
      }),
    });

    const response = await request(app).get('/api/v1/health/ready');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        status: 'ready',
        database: {
          ready: true,
          state: 'connected',
          responsive: true,
        },
      },
    });
  });

  it('returns 503 SERVICE_UNAVAILABLE on GET /health/ready when database is unavailable', async () => {
    const config = createTestConfig();
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });
    const app = createApp({
      config,
      logger,
      checkDatabaseReadiness: async () => ({
        ready: false,
        state: 'disconnected',
        responsive: false,
      }),
    });

    const response = await request(app).get('/health/ready');
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Service is not ready',
        details: {
          status: 'unavailable',
          database: {
            ready: false,
            state: 'disconnected',
            responsive: false,
          },
        },
      },
    });
  });
});
