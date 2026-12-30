import type { Server } from 'node:http';
import { createApp } from '@/app.js';
import { createLogger, setLogger } from '@/common/logger.js';
import { loadConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';

async function startServer(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger({
    level: config.logLevel,
    serviceName: config.appName,
    environment: config.nodeEnv,
  });
  setLogger(logger);

  await connectDatabase(config, logger);

  const app = createApp({ config, logger });

  const server: Server = app.listen(config.port, '0.0.0.0', () => {
    logger.info(
      {
        host: '0.0.0.0',
        port: config.port,
        apiPrefix: config.apiPrefix,
        environment: config.nodeEnv,
      },
      'Smart Attendance backend server listening',
    );
  });

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down backend server');

    await new Promise<void>((resolve) => {
      server.close((err) => {
        if (err) {
          logger.error({ err }, 'Error while closing HTTP server');
        }
        resolve();
      });
    });

    await disconnectDatabase(logger);
    logger.info('Backend shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    process.exit(1);
  });

  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    process.exit(1);
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start backend server:', error instanceof Error ? error.message : error);
  process.exit(1);
});
