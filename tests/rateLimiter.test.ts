

import Redis from 'ioredis';
const testRedis = new Redis({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: parseInt(process.env.REDIS_PORT ?? '6379'),
  db: 1, 
  maxRetriesPerRequest: 3,
});
async function checkSlidingWindow(
  redis: Redis,
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; count: number; remaining: number }> {
  const now = Date.now();
  const windowStart = now - windowMs;
  const memberId = `${now}-${Math.random().toString(36).slice(2)}`;

  const pipeline = redis.pipeline();
  pipeline.zremrangebyscore(key, '-inf', windowStart.toString());
  pipeline.zadd(key, 'NX', now, memberId);
  pipeline.zcard(key);
  pipeline.pexpire(key, windowMs);

  const results = await pipeline.exec();
  const count = (results![2][1] as number) ?? 0;

  return {
    allowed: count <= limit,
    count,
    remaining: Math.max(0, limit - count),
  };
}
describe('Sliding Window Rate Limiter', () => {
  const keyPrefix = `test:rl:${Date.now()}`;

  afterAll(async () => {
    const keys = await testRedis.keys(`${keyPrefix}*`);
    if (keys.length > 0) await testRedis.del(...keys);
    await testRedis.quit();
  });

  afterEach(async () => {
    const keys = await testRedis.keys(`${keyPrefix}*`);
    if (keys.length > 0) await testRedis.del(...keys);
  });
  it('should allow requests below the limit', async () => {
    const key = `${keyPrefix}:below-limit`;
    const limit = 5;
    const windowMs = 60_000;

    for (let i = 1; i <= limit; i++) {
      const result = await checkSlidingWindow(testRedis, key, limit, windowMs);
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(i);
    }
  });
  it('should reject the request that exceeds the limit', async () => {
    const key = `${keyPrefix}:exceed-limit`;
    const limit = 5;
    const windowMs = 60_000;

    for (let i = 0; i < limit; i++) {
      await checkSlidingWindow(testRedis, key, limit, windowMs);
    }

    const result = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(result.allowed).toBe(false);
    expect(result.count).toBeGreaterThan(limit);
  });
  it('should correctly enforce the limit across window boundaries (sliding window correctness)', async () => {
    const key = `${keyPrefix}:window-boundary`;
    const limit = 5;
    const windowMs = 200;

    for (let i = 0; i < limit; i++) {
      const result = await checkSlidingWindow(testRedis, key, limit, windowMs);
      expect(result.allowed).toBe(true);
    }

    const blockedResult = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(blockedResult.allowed).toBe(false);

    await new Promise(resolve => setTimeout(resolve, 250));

    const newWindowResult = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(newWindowResult.allowed).toBe(true);
    expect(newWindowResult.count).toBe(1);
  });
  it('should track burst requests in a short window', async () => {
    const key = `${keyPrefix}:burst`;
    const limit = 10;
    const windowMs = 5_000; 

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkSlidingWindow(testRedis, key, limit, windowMs)
      )
    );

    const allowedCount = results.filter(r => r.allowed).length;
    expect(allowedCount).toBe(10);

    const burst11 = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(burst11.allowed).toBe(false);
  });
  it('should only remove entries older than the window, preserving recent ones', async () => {
    const key = `${keyPrefix}:partial-expiry`;
    const limit = 10;
    const windowMs = 300; 

    for (let i = 0; i < 3; i++) {
      await checkSlidingWindow(testRedis, key, limit, windowMs);
    }

    await new Promise(resolve => setTimeout(resolve, 200));

    for (let i = 0; i < 3; i++) {
      await checkSlidingWindow(testRedis, key, limit, windowMs);
    }

    const result = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(result.count).toBeGreaterThanOrEqual(3);
    expect(result.count).toBeLessThanOrEqual(7); 

    await new Promise(resolve => setTimeout(resolve, 150));

    const afterExpiry = await checkSlidingWindow(testRedis, key, limit, windowMs);
    expect(afterExpiry.count).toBeLessThanOrEqual(5);
  });
  it('should correctly decrement the remaining count with each request', async () => {
    const key = `${keyPrefix}:remaining`;
    const limit = 5;
    const windowMs = 60_000;

    for (let expected = limit; expected > 0; expected--) {
      const result = await checkSlidingWindow(testRedis, key, limit, windowMs);
      expect(result.remaining).toBe(expected - 1);
    }
  });
  it('should maintain separate counters for different tenants/keys', async () => {
    const keyA = `${keyPrefix}:tenant-a`;
    const keyB = `${keyPrefix}:tenant-b`;
    const limit = 3;
    const windowMs = 60_000;

    for (let i = 0; i < limit; i++) {
      await checkSlidingWindow(testRedis, keyA, limit, windowMs);
    }
    const tenantABlocked = await checkSlidingWindow(testRedis, keyA, limit, windowMs);
    expect(tenantABlocked.allowed).toBe(false);

    const tenantBResult = await checkSlidingWindow(testRedis, keyB, limit, windowMs);
    expect(tenantBResult.allowed).toBe(true);
    expect(tenantBResult.count).toBe(1); 
  });
});
