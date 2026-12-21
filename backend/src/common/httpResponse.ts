import type { Response } from 'express';

export interface ResponseMeta {
  requestId?: string;
  timestamp: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorPayload;
}

/**
 * Sends a standardized JSON success response.
 */
export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
): Response<ApiSuccessResponse<T>> {
  const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;

  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    meta: {
      ...(requestId ? { requestId } : {}),
      timestamp: new Date().toISOString(),
    },
  };

  return res.status(statusCode).json(payload);
}

/**
 * Builds a standardized JSON error response envelope.
 */
export function buildErrorResponse(params: {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}): ApiErrorResponse {
  return {
    success: false,
    error: {
      code: params.code,
      message: params.message,
      ...(params.details !== undefined ? { details: params.details } : {}),
      ...(params.requestId ? { requestId: params.requestId } : {}),
      timestamp: new Date().toISOString(),
    },
  };
}
