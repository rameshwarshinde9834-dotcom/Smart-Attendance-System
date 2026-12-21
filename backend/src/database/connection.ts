import mongoose from 'mongoose';
import { DatabaseError } from '@/common/errors.js';
import type { AppLogger } from '@/common/logger.js';
import type { AppConfig } from '@/config/env.js';

export type DatabaseConnectionState =
  'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface DatabaseStatus {
  state: DatabaseConnectionState;
  readyState: number;
  isConnected: boolean;
  databaseName: string | null;
}

const READY_STATE_MAP: Record<number, DatabaseConnectionState> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersAttached = false;

/**
 * Strips credentials from a MongoDB URI before logging.
 */
export function sanitizeMongoUri(uri: string): string {
  try {
    const parsed = new URL(uri);
    if (parsed.username || parsed.password) {
      parsed.username = '***';
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return uri.replace(/\/\/([^/@]+)@/, '//***:***@');
  }
}

function attachConnectionListeners(logger: AppLogger): void {
  if (listenersAttached) {
    return;
  }

  mongoose.connection.on('connected', () => {
    logger.info({ database: mongoose.connection.name || null }, 'MongoDB connection established');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB connection disconnected');
  });

  mongoose.connection.on('error', (error) => {
    logger.error({ err: error }, 'MongoDB connection error');
  });

  listenersAttached = true;
}

/**
 * Connects the shared Mongoose client using validated runtime configuration.
 */
export async function connectDatabase(config: AppConfig, logger: AppLogger): Promise<void> {
  attachConnectionListeners(logger);

  if (mongoose.connection.readyState === 1) {
    return;
  }

  const safeUri = sanitizeMongoUri(config.mongodb.uri);
  logger.info({ uri: safeUri }, 'Connecting to MongoDB');

  try {
    await mongoose.connect(config.mongodb.uri, {
      serverSelectionTimeoutMS: config.mongodb.connectTimeoutMs,
      maxPoolSize: config.mongodb.maxPoolSize,
    });
  } catch (error) {
    logger.error({ err: error, uri: safeUri }, 'Failed to connect to MongoDB');
    throw new DatabaseError('Unable to connect to MongoDB', error);
  }
}

/**
 * Gracefully closes the shared Mongoose connection.
 */
export async function disconnectDatabase(logger?: AppLogger): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger?.info('MongoDB connection closed');
}

/**
 * Returns current connection state metadata for health/readiness checks.
 */
export function getDatabaseStatus(): DatabaseStatus {
  const readyState = mongoose.connection.readyState;
  return {
    state: READY_STATE_MAP[readyState] ?? 'unknown',
    readyState,
    isConnected: readyState === 1,
    databaseName: readyState === 1 ? (mongoose.connection.name ?? null) : null,
  };
}

/**
 * Executes a lightweight ping command when connected to verify active database responsiveness.
 */
export async function pingDatabase(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }

  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}
