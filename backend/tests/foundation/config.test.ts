import { describe, expect, it } from 'vitest';
import { ConfigError } from '@/common/errors.js';
import { parseConfig } from '@/config/env.js';

describe('Runtime configuration (parseConfig)', () => {
  it('parses valid environment settings and applies sensible defaults', () => {
    const config = parseConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/smart_attendance_test',
    });

    expect(config.nodeEnv).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.port).toBe(4000);
    expect(config.apiPrefix).toBe('/api/v1');
    expect(config.logLevel).toBe('debug');
    expect(config.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:3000']);
    expect(config.mongodb).toEqual({
      uri: 'mongodb://127.0.0.1:27017/smart_attendance_test',
      connectTimeoutMs: 5000,
      maxPoolSize: 10,
    });
  });

  it('normalizes API_PREFIX trailing slash and parses custom CORS origins', () => {
    const config = parseConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      API_PREFIX: '/api/v2/',
      CORS_ORIGIN: 'https://app.example.com, https://admin.example.com ',
      MONGODB_URI: 'mongodb+srv://cluster0.example.mongodb.net/attendance',
    });

    expect(config.isProduction).toBe(true);
    expect(config.port).toBe(8080);
    expect(config.apiPrefix).toBe('/api/v2');
    expect(config.logLevel).toBe('info');
    expect(config.corsOrigins).toEqual(['https://app.example.com', 'https://admin.example.com']);
  });

  it('throws ConfigError when MONGODB_URI is missing', () => {
    expect(() => parseConfig({})).toThrowError(ConfigError);
  });

  it('throws ConfigError when MONGODB_URI has an invalid scheme', () => {
    expect(() =>
      parseConfig({
        MONGODB_URI: 'postgres://localhost:5432/db',
      }),
    ).toThrowError(ConfigError);
  });

  it('throws ConfigError when PORT is out of range', () => {
    expect(() =>
      parseConfig({
        PORT: '70000',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/smart_attendance_test',
      }),
    ).toThrowError(ConfigError);
  });
});
