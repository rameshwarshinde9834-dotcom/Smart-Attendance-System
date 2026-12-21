import type { RequestHandler } from 'express';
import { NotFoundError } from '@/common/errors.js';

/**
 * Forwards unmatched routes to the centralized error handler using the common 404 error type.
 */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
};
