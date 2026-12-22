export const ErrorCode = {
  CONFIG_ERROR: 'CONFIG_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  DATABASE_ERROR: 'DATABASE_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface AppErrorOptions {
  statusCode: number;
  code: ErrorCodeValue | string;
  message: string;
  details?: unknown;
  isOperational?: boolean;
  cause?: unknown;
}

/**
 * Base application error for operational and infrastructure failures.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.isOperational = options.isOperational ?? true;
    this.details = options.details;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, details?: unknown) {
    super({
      statusCode: 500,
      code: ErrorCode.CONFIG_ERROR,
      message,
      details,
      isOperational: false,
    });
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super({
      statusCode: 400,
      code: ErrorCode.BAD_REQUEST,
      message,
      details,
    });
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Request validation failed', details?: unknown) {
    super({
      statusCode: 400,
      code: ErrorCode.VALIDATION_ERROR,
      message,
      details,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', details?: unknown) {
    super({
      statusCode: 401,
      code: ErrorCode.UNAUTHORIZED,
      message,
      details,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied', details?: unknown) {
    super({
      statusCode: 403,
      code: ErrorCode.FORBIDDEN,
      message,
      details,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details?: unknown) {
    super({
      statusCode: 404,
      code: ErrorCode.NOT_FOUND,
      message,
      details,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details?: unknown) {
    super({
      statusCode: 409,
      code: ErrorCode.CONFLICT,
      message,
      details,
    });
  }
}

export class TooManyRequestsError extends AppError {
  public readonly retryAfterSeconds?: number;

  constructor(
    message = 'Too many requests. Please try again later.',
    retryAfterSeconds?: number,
    details?: unknown,
  ) {
    super({
      statusCode: 429,
      code: ErrorCode.TOO_MANY_REQUESTS,
      message,
      details:
        retryAfterSeconds !== undefined
          ? {
              ...(typeof details === 'object' && details !== null ? details : {}),
              retryAfterSeconds,
            }
          : details,
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', cause?: unknown) {
    super({
      statusCode: 503,
      code: ErrorCode.DATABASE_ERROR,
      message,
      cause,
    });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable', details?: unknown) {
    super({
      statusCode: 503,
      code: ErrorCode.SERVICE_UNAVAILABLE,
      message,
      details,
    });
  }
}
