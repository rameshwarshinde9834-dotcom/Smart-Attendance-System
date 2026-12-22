import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, ErrorCode, TooManyRequestsError } from '@/common/errors.js';
import { buildErrorResponse } from '@/common/httpResponse.js';
import type { AppLogger } from '@/common/logger.js';

function isJsonSyntaxError(err: unknown): err is SyntaxError & { status?: number; type?: string } {
  return (
    err instanceof SyntaxError &&
    typeof (err as { status?: unknown }).status === 'number' &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  );
}

/**
 * Centralized Express error handler producing consistent, sanitized JSON error responses.
 */
export function createErrorHandler(logger: AppLogger, isProduction: boolean): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;

    if (res.headersSent) {
      logger.error({ err, requestId }, 'Error occurred after headers were already sent');
      return;
    }

    if (err instanceof AppError) {
      const logLevel = err.statusCode >= 500 ? 'error' : 'warn';
      logger[logLevel](
        {
          requestId,
          code: err.code,
          statusCode: err.statusCode,
          method: req.method,
          path: req.originalUrl,
          err: err.statusCode >= 500 ? err : undefined,
        },
        err.message,
      );

      const safeMessage =
        isProduction && err.statusCode >= 500 && !err.isOperational
          ? 'Internal server error'
          : err.message;

      const safeDetails = isProduction && err.statusCode >= 500 ? undefined : err.details;

      if (err instanceof TooManyRequestsError && err.retryAfterSeconds !== undefined) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }

      res.status(err.statusCode).json(
        buildErrorResponse({
          code: err.code,
          message: safeMessage,
          details: safeDetails,
          requestId,
        }),
      );
      return;
    }

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      logger.warn(
        { requestId, code: ErrorCode.VALIDATION_ERROR, method: req.method, path: req.originalUrl },
        'Request validation failed',
      );
      res.status(400).json(
        buildErrorResponse({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'Request validation failed',
          details,
          requestId,
        }),
      );
      return;
    }

    if (isJsonSyntaxError(err)) {
      logger.warn(
        { requestId, code: ErrorCode.BAD_REQUEST, method: req.method, path: req.originalUrl },
        'Malformed JSON request body',
      );
      res.status(400).json(
        buildErrorResponse({
          code: ErrorCode.BAD_REQUEST,
          message: 'Malformed JSON request body',
          requestId,
        }),
      );
      return;
    }

    logger.error(
      {
        err,
        requestId,
        method: req.method,
        path: req.originalUrl,
      },
      'Unhandled application error',
    );

    res.status(500).json(
      buildErrorResponse({
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Internal server error',
        requestId,
      }),
    );
  };
}
