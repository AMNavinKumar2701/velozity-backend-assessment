

import Redis, { RedisOptions } from 'ioredis';
import { config } from './env';

const redisOptions: RedisOptions = {
  host: config.REDIS_HOST,
  port: config.REDIS_PORT,

  ...(config.REDIS_PASSWORD ? { password: config.REDIS_PASSWORD } : {}),

  retryStrategy(times: number) {
    if (times > 10) {
      return null;
    }
    return Math.min(times * 100 * Math.pow(2, times), 30000);
  },

  reconnectOnError(err: Error) {
    const targetErrors = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT'];
    return targetErrors.some(code => err.message.includes(code));
  },

  keepAlive: 5000,
};
export const redis = new Redis(redisOptions);

redis.on('connect', () => console.log('[Redis] Connected'));
redis.on('error', (err) => console.error('[Redis] Error:', err.message));
redis.on('reconnecting', (ms: number) => console.warn(`[Redis] Reconnecting in ${ms}ms`));
export const redisForBull = new Redis({
  ...redisOptions,
  maxRetriesPerRequest: null, 
});

redisForBull.on('connect', () => console.log('[Redis/BullMQ] Connected'));
redisForBull.on('error', (err) => console.error('[Redis/BullMQ] Error:', err.message));
process.on('beforeExit', async () => {
  await redis.quit();
  await redisForBull.quit();
});