export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly requestId?: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
  }
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: {
    requestId?: string;
    timestamp?: string;
  };
}

interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
    timestamp?: string;
  };
}

type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

const RAW_API_BASE_URL =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ??
  '/api/v1';

const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '');

const SESSION_STORAGE_KEY = 'sa_session_bearer';
const CSRF_STORAGE_KEY = 'sa_csrf_token';

let csrfTokenMemory: string | null = null;
let sessionTokenMemory: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfTokenMemory = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.sessionStorage.setItem(CSRF_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(CSRF_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access restriction
    }
  }
}

export function getCsrfToken(): string | null {
  if (csrfTokenMemory) {
    return csrfTokenMemory;
  }
  if (typeof document !== 'undefined') {
    const match = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith('sa_csrf='));
    if (match) {
      return decodeURIComponent(match.split('=').slice(1).join('='));
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(CSRF_STORAGE_KEY);
      if (stored) {
        csrfTokenMemory = stored;
        return stored;
      }
    } catch {
      // Ignore storage access restriction
    }
  }
  return null;
}

export function setSessionToken(token: string | null): void {
  sessionTokenMemory = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access restriction
    }
  }
}

export function getSessionToken(): string | null {
  if (sessionTokenMemory) {
    return sessionTokenMemory;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        sessionTokenMemory = stored;
        return stored;
      }
    } catch {
      // Ignore storage access restriction
    }
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const bearer = getSessionToken();
  if (bearer && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${bearer}`);
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      method,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Please verify the backend service is running.',
    });
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || !parsed.success) {
    const errorPayload = parsed && !parsed.success ? parsed.error : undefined;
    let message = errorPayload?.message ?? `Request failed with status ${response.status}`;

    if (
      Array.isArray(errorPayload?.details) &&
      errorPayload.details.length > 0 &&
      (errorPayload.code === 'VALIDATION_ERROR' || message === 'Request validation failed')
    ) {
      const detailMessages = errorPayload.details
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'message' in item) {
            const detailObj = item as { field?: unknown; message?: unknown };
            if (typeof detailObj.message === 'string' && detailObj.message.trim()) {
              return detailObj.message.trim();
            }
          }
          return null;
        })
        .filter((msg): msg is string => Boolean(msg));

      if (detailMessages.length > 0) {
        message = Array.from(new Set(detailMessages)).join('. ');
      }
    }

    throw new ApiError({
      status: response.status,
      code: errorPayload?.code ?? 'HTTP_ERROR',
      message,
      details: errorPayload?.details,
      requestId: errorPayload?.requestId,
    });
  }

  return parsed.data;
}
