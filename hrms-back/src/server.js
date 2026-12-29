import env from './config/env.js';
import app from './app.js';
import { closeDatabase } from './database/knex.js';
import logger from './utils/logger.js';

const server = app.listen(env.PORT, () => {
  logger.info('KFC HRMS backend listening', {
    port: env.PORT,
    environment: env.NODE_ENV,
    timezone: env.APP_TIMEZONE,
  });
});

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error('Error closing HTTP server', { errorMessage: closeErr.message });
    }

    try {
      await closeDatabase();
      logger.info('Database pool closed');
      process.exit(closeErr ? 1 : 0);
    } catch (dbErr) {
      logger.error('Error closing database pool', { errorMessage: dbErr.message });
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
