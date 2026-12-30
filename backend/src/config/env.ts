import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { ConfigError } from '@/common/errors.js';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const NODE_ENVS = ['development', 'test', 'production'] as const;

const envSchema = z.object({
  NODE_ENV: z.enum(NODE_ENVS).default('development'),
  PORT: z.coerce
    .number()
    .int()
    .min(1, 'PORT must be >= 1')
    .max(65535, 'PORT must be <= 65535')
    .default(4000),
  APP_NAME: z.string().trim().min(1).default('smart-attendance-backend'),
  API_PREFIX: z
    .string()
    .trim()
    .min(1)
    .refine((val) => val.startsWith('/'), 'API_PREFIX must start with "/"')
    .transform((val) => (val.length > 1 && val.endsWith('/') ? val.slice(0, -1) : val))
    .default('/api/v1'),
  CORS_ORIGIN: z.string().trim().default('http://localhost:5173,http://localhost:3000'),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  MONGODB_URI: z
    .string({ required_error: 'MONGODB_URI is required' })
    .trim()
    .min(1, 'MONGODB_URI cannot be empty')
    .refine(
      (val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with "mongodb://" or "mongodb+srv://"',
    ),
  MONGODB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(10),
  AUTH_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  AUTH_REMEMBER_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  AUTH_COOKIE_NAME: z.string().trim().min(1).default('sa_session'),
  AUTH_CSRF_COOKIE_NAME: z.string().trim().min(1).default('sa_csrf'),
  AUTH_COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  AUTH_COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(5),
  AUTH_LOCKOUT_SECONDS: z.coerce.number().int().min(1).max(86400).default(300),
  AUTH_RECOVERY_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
});

export type LogLevel = (typeof LOG_LEVELS)[number];
export type NodeEnv = (typeof NODE_ENVS)[number];

export interface AppConfig {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  isTest: boolean;
  port: number;
  appName: string;
  apiPrefix: string;
  corsOrigins: string[];
  logLevel: LogLevel;
  mongodb: {
    uri: string;
    connectTimeoutMs: number;
    maxPoolSize: number;
  };
  auth: {
    sessionTtlHours: number;
    rememberTtlHours: number;
    cookieName: string;
    csrfCookieName: string;
    cookieSecure: boolean;
    cookieSameSite: 'lax' | 'strict' | 'none';
    maxFailedAttempts: number;
    lockoutSeconds: number;
    recoveryTtlMinutes: number;
  };
}

/**
 * Parses and validates raw environment variables into a typed AppConfig.
 */
export function parseConfig(rawEnv: Record<string, string | undefined>): AppConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      field: issue.path.join('.') || 'env',
      message: issue.message,
    }));
    const summary = issues.map((i) => `${i.field}: ${i.message}`).join('; ');
    throw new ConfigError(`Invalid application configuration: ${summary}`, issues);
  }

  const data = parsed.data;
  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);

  const defaultLogLevel: LogLevel =
    data.NODE_ENV === 'test' ? 'silent' : data.NODE_ENV === 'production' ? 'info' : 'debug';

  return {
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    isTest: data.NODE_ENV === 'test',
    port: data.PORT,
    appName: data.APP_NAME,
    apiPrefix: data.API_PREFIX,
    corsOrigins,
    logLevel: data.LOG_LEVEL ?? defaultLogLevel,
    mongodb: {
      uri: data.MONGODB_URI,
      connectTimeoutMs: data.MONGODB_CONNECT_TIMEOUT_MS,
      maxPoolSize: data.MONGODB_MAX_POOL_SIZE,
    },
    auth: {
      sessionTtlHours: data.AUTH_SESSION_TTL_HOURS,
      rememberTtlHours: data.AUTH_REMEMBER_TTL_HOURS,
      cookieName: data.AUTH_COOKIE_NAME,
      csrfCookieName: data.AUTH_CSRF_COOKIE_NAME,
      cookieSecure:
        data.AUTH_COOKIE_SAMESITE === 'none'
          ? true
          : data.AUTH_COOKIE_SECURE !== undefined
            ? data.AUTH_COOKIE_SECURE === 'true'
            : data.NODE_ENV === 'production',
      cookieSameSite: data.AUTH_COOKIE_SAMESITE,
      maxFailedAttempts: data.AUTH_MAX_FAILED_ATTEMPTS,
      lockoutSeconds: data.AUTH_LOCKOUT_SECONDS,
      recoveryTtlMinutes: data.AUTH_RECOVERY_TTL_MINUTES,
    },
  };
}

let cachedConfig: AppConfig | null = null;

/**
 * Loads `.env` (outside test runs unless requested) and returns the validated singleton config.
 */
export function loadConfig(options?: { reload?: boolean; loadEnvFile?: boolean }): AppConfig {
  if (cachedConfig && !options?.reload) {
    return cachedConfig;
  }

  const shouldLoadEnvFile = options?.loadEnvFile ?? process.env.NODE_ENV !== 'test';
  if (shouldLoadEnvFile) {
    loadDotenv();
  }

  cachedConfig = parseConfig(process.env);
  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}
