import { describe, expect, it } from 'vitest';
import { DatabaseError } from '@/common/errors.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import {
  connectDatabase,
  getDatabaseStatus,
  pingDatabase,
  sanitizeMongoUri,
} from '@/database/connection.js';

describe('Database foundation infrastructure', () => {
  it('masks credentials in MongoDB connection URIs', () => {
    expect(sanitizeMongoUri('mongodb://admin:secretPass@localhost:27017/smart_attendance')).toBe(
      'mongodb://***:***@localhost:27017/smart_attendance',
    );
    expect(sanitizeMongoUri('mongodb://127.0.0.1:27017/smart_attendance')).toBe(
      'mongodb://127.0.0.1:27017/smart_attendance',
    );
  });

  it('reports disconnected status and false ping when not connected', async () => {
    const status = getDatabaseStatus();
    expect(status).toEqual({
      state: 'disconnected',
      readyState: 0,
      isConnected: false,
      databaseName: null,
    });
    expect(await pingDatabase()).toBe(false);
  });

  it('throws DatabaseError when connecting to an unreachable MongoDB endpoint', async () => {
    const config = parseConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://127.0.0.1:1/unreachable_test_db',
      MONGODB_CONNECT_TIMEOUT_MS: '500',
    });
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });

    await expect(connectDatabase(config, logger)).rejects.toThrowError(DatabaseError);
  });
});
