import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '@/app.js';
import { AppError, BadRequestError, ForbiddenError } from '@/common/errors.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import { createErrorHandler } from '@/middleware/errorHandler.js';
import { notFoundHandler } from '@/middleware/notFoundHandler.js';
import { createRequestContextMiddleware } from '@/middleware/requestContext.js';

function buildTestAppWithRoutes(
  setupRoutes: (app: express.Express) => void,
  nodeEnv: 'test' | 'production' = 'test',
) {
  const config = parseConfig({
    NODE_ENV: nodeEnv,
    LOG_LEVEL: 'silent',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/smart_attendance_test',
  });
  const logger = createLogger({
    level: 'silent',
    serviceName: config.appName,
    environment: config.nodeEnv,
  });

  const app = express();
  app.use(express.json());
  app.use(createRequestContextMiddleware(logger));
  setupRoutes(app);
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger, config.isProduction));
  return app;
}

describe('Centralized error handling', () => {
  it('returns standardized 404 response for unknown routes', async () => {
    const config = parseConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/smart_attendance_test',
    });
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });
    const app = createApp({ config, logger });

    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/v1/does-not-exist not found',
      },
    });
    expect(typeof response.body.error.requestId).toBe('string');
    expect(typeof response.body.error.timestamp).toBe('string');
  });

  it('returns 400 BAD_REQUEST for malformed JSON payloads', async () => {
    const app = buildTestAppWithRoutes((instance) => {
      instance.post('/echo', (_req, res) => res.json({ ok: true }));
    });

    const response = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Malformed JSON request body',
      },
    });
  });

  it('formats operational AppError instances cleanly', async () => {
    const app = buildTestAppWithRoutes((instance) => {
      instance.get('/bad', () => {
        throw new BadRequestError('Invalid date range', { field: 'startDate' });
      });
      instance.get('/forbidden', () => {
        throw new ForbiddenError('Tenant access denied');
      });
    });

    const badRes = await request(app).get('/bad');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Invalid date range',
      details: { field: 'startDate' },
    });

    const forbiddenRes = await request(app).get('/forbidden');
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Tenant access denied',
    });
  });

  it('formats ZodError into 400 VALIDATION_ERROR', async () => {
    const schema = z.object({ name: z.string().min(2) });
    const app = buildTestAppWithRoutes((instance) => {
      instance.post('/validate', (req, res) => {
        schema.parse(req.body);
        res.json({ ok: true });
      });
    });

    const response = await request(app).post('/validate').send({ name: '' });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: [{ field: 'name' }],
    });
  });

  it('sanitizes unexpected errors as 500 INTERNAL_ERROR without leaking details', async () => {
    const app = buildTestAppWithRoutes((instance) => {
      instance.get('/boom', () => {
        throw new Error('Sensitive database connection string leak');
      });
    }, 'production');

    const response = await request(app).get('/boom');
    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('Sensitive database');
  });

  it('hides non-operational 500 AppError details in production', async () => {
    const app = buildTestAppWithRoutes((instance) => {
      instance.get('/internal-app-err', () => {
        throw new AppError({
          statusCode: 500,
          code: 'INTERNAL_FAILURE',
          message: 'Internal secret detail',
          details: { raw: 'sensitive' },
          isOperational: false,
        });
      });
    }, 'production');

    const response = await request(app).get('/internal-app-err');
    expect(response.status).toBe(500);
    expect(response.body.error.message).toBe('Internal server error');
    expect(response.body.error.details).toBeUndefined();
  });
});
