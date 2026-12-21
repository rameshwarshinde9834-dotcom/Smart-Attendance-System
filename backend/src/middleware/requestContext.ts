import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { AppLogger } from '@/common/logger.js';

const MAX_REQUEST_ID_LENGTH = 128;

function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (trimmed.length > 0 && trimmed.length <= MAX_REQUEST_ID_LENGTH) {
      return trimmed;
    }
  }
  return randomUUID();
}

/**
 * Attaches correlation/request ID and logs structured request completion metadata.
 */
export function createRequestContextMiddleware(logger: AppLogger): RequestHandler {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const requestId = resolveRequestId(req.headers['x-request-id']);

    res.locals.requestId = requestId;
    res.locals.logger = logger.child({ requestId });
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const logPayload = {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      };

      if (res.statusCode >= 500) {
        logger.error(logPayload, 'HTTP request completed with server error');
      } else if (res.statusCode >= 400) {
        logger.warn(logPayload, 'HTTP request completed with client error');
      } else {
        logger.info(logPayload, 'HTTP request completed');
      }
    });

    next();
  };
}
