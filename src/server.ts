

import './config/env';
import { config } from './config/env';

import app from './app';
import { db } from './config/database';
import { redis } from './config/redis';
import { emailWorker } from './modules/email/email.queue';
async function start(): Promise<void> {
  try {
    await db.$queryRaw`SELECT 1`;
    console.log('[Server] Database connection verified');
  } catch (err) {
    console.error('[Server] Database connection failed:', err);
    process.exit(1); 
  }

  try {
    await redis.ping();
    console.log('[Server] Redis connection verified');
  } catch (err) {
    console.error('[Server] Redis connection failed:', err);
    process.exit(1);
  }

  const server = app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`[Server] Velozity API running on http://0.0.0.0:${config.PORT}`);
    console.log(`[Server] Environment: ${config.NODE_ENV}`);
  });
  const shutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}. Starting graceful shutdown...`);

    server.close(async () => {
      console.log('[Server] HTTP server closed');

      await emailWorker.close();
      console.log('[Server] Email worker closed');

      await redis.quit();
      console.log('[Server] Redis disconnected');

      await db.$disconnect();
      console.log('[Server] Database disconnected');

      console.log('[Server] Graceful shutdown complete');
      process.exit(0);
    });

    setTimeout(() => {
      console.error('[Server] Graceful shutdown timed out. Forcing exit.');
      process.exit(1);
    }, 30_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    console.error('[Server] Unhandled rejection:', reason);
    process.exit(1);
  });
}

start().catch(err => {
  console.error('[Server] Failed to start:', err);
  process.exit(1);
});
