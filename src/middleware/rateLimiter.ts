

import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis';
import { config } from '../config/env';
import { RateLimitError } from '../utils/errors';
import type {
  AuthenticatedRequest,
  RateLimitResult,
  RateLimitTier,
  EndpointRateLimitConfig,
} from '../types';
async function checkSlidingWindow(
  key: string,         
  limit: number,       
  windowMs: number,    
  tier: RateLimitTier  
): Promise<RateLimitResult> {
  const now = Date.now();                   
  const windowStart = now - windowMs;       

  const memberId = `${now}-${Math.random().toString(36).slice(2)}`;
  const pipeline = redis.pipeline() as any;

  pipeline.zremrangebyscore(key, '-inf', windowStart.toString());

  pipeline.zadd(key, 'NX', now, memberId);

  pipeline.zcard(key);

  pipeline.zrange(key, 0, 0, 'WITHSCORES');

  pipeline.pexpire(key, windowMs);

  const results = await pipeline.exec();

  if (!results) {
    throw new Error(`Redis pipeline returned null for key: ${key}`);
  }

  const count = (results[2][1] as number) ?? 0;

  const rangeResult = results[3][1] as string[];
  const oldestTimestamp = rangeResult && rangeResult.length >= 2
    ? parseInt(rangeResult[1], 10)  
    : now;

  const resetAtMs = oldestTimestamp + windowMs;
  const resetAtSeconds = Math.ceil(resetAtMs / 1000); 

  return {
    allowed: count <= limit,          
    tier,
    limit,
    count,
    remaining: Math.max(0, limit - count), 
    resetAt: resetAtSeconds,
  };
}
function setRateLimitHeaders(res: Response, result: RateLimitResult): void {
  res.setHeader('X-RateLimit-Limit', result.limit.toString());

  res.setHeader('X-RateLimit-Remaining', result.remaining.toString());

  res.setHeader('X-RateLimit-Reset', result.resetAt.toString());

  res.setHeader('X-RateLimit-Tier', result.tier);
}
async function maybeQueueWarningEmail(tenantId: string, count: number, limit: number): Promise<void> {
  const threshold = config.RATE_LIMIT_WARNING_THRESHOLD; 

  if (count / limit < threshold) return;

  const throttleKey = `rl:warning_sent:${tenantId}`;

  const wasSet = await (redis as any).set(throttleKey, '1', 'NX', 'EX', 3600);

  if (wasSet === 'OK') {
    const { emailService } = await import('../modules/email/email.service');
    const { db } = await import('../config/database');

    const owner = await db.user.findFirst({
      where: { tenantId, role: 'OWNER' },
      select: { email: true, name: true },
    });

    if (owner) {
      await emailService.queueRateLimitWarning(tenantId, owner.email, {
        currentCount: count,
        limit,
        percentage: Math.round((count / limit) * 100),
      });
    }
  }
}
export function rateLimiter(endpointConfig?: EndpointRateLimitConfig) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenantReq = req as AuthenticatedRequest;

      if (!tenantReq.tenant) {
        return next();
      }

      const { tenantId, apiKeyId } = tenantReq.tenant;
      const globalKey = `rl:global:${tenantId}`;
      const globalLimit = config.RATE_LIMIT_GLOBAL;      
      const globalWindowMs = 60 * 1000;                  

      const globalResult = await checkSlidingWindow(
        globalKey,
        globalLimit,
        globalWindowMs,
        'global'
      );

      setRateLimitHeaders(res, globalResult);

      maybeQueueWarningEmail(tenantId, globalResult.count, globalLimit).catch(
        err => console.error('[RateLimit] Warning email error:', err)
      );

      if (!globalResult.allowed) {
        const resetInSeconds = globalResult.resetAt - Math.floor(Date.now() / 1000);
        throw new RateLimitError({
          tier: 'global',
          limit: globalResult.limit,
          count: globalResult.count,
          resetInSeconds: Math.max(0, resetInSeconds),
        });
      }
      if (endpointConfig) {
        const routePath = endpointConfig.keyPrefix
          ?? `${req.method}:${req.route?.path ?? req.path}`;
        const endpointKey = `rl:endpoint:${tenantId}:${routePath}`;

        const endpointResult = await checkSlidingWindow(
          endpointKey,
          endpointConfig.limit,
          60 * 1000,         
          'endpoint'
        );

        if (!endpointResult.allowed) {
          setRateLimitHeaders(res, endpointResult);
          const resetInSeconds = endpointResult.resetAt - Math.floor(Date.now() / 1000);
          throw new RateLimitError({
            tier: 'endpoint',
            limit: endpointResult.limit,
            count: endpointResult.count,
            resetInSeconds: Math.max(0, resetInSeconds),
          });
        }
      }
      const burstKey = `rl:burst:${apiKeyId}`;
      const burstLimit = config.RATE_LIMIT_BURST; 
      const burstWindowMs = 5 * 1000;             

      const burstResult = await checkSlidingWindow(
        burstKey,
        burstLimit,
        burstWindowMs,
        'burst'
      );

      if (!burstResult.allowed) {
        setRateLimitHeaders(res, burstResult);
        const resetInSeconds = burstResult.resetAt - Math.floor(Date.now() / 1000);
        throw new RateLimitError({
          tier: 'burst',
          limit: burstResult.limit,
          count: burstResult.count,
          resetInSeconds: Math.max(0, resetInSeconds),
        });
      }
      const endpoint = `${req.method}:${req.route?.path ?? req.path}`;
      incrementTenantMetrics(tenantId, endpoint).catch(
        err => console.error('[RateLimit] Metrics increment error:', err)
      );

      next();
    } catch (err) {
      next(err);
    }
  };
}
async function incrementTenantMetrics(tenantId: string, endpoint: string): Promise<void> {
  const { db } = await import('../config/database');

  const now = new Date();
  const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  await db.tenantMetrics.upsert({
    where: { tenantId_billingPeriod: { tenantId, billingPeriod } },
    update: { totalRequests: { increment: 1 } },
    create: { tenantId, billingPeriod, totalRequests: 1 },
  });

  await db.endpointMetric.upsert({
    where: { tenantId_billingPeriod_endpoint: { tenantId, billingPeriod, endpoint } },
    update: { count: { increment: 1 } },
    create: { tenantId, billingPeriod, endpoint, count: 1 },
  });
}
export async function recordRateLimitBreach(tenantId: string): Promise<void> {
  const { db } = await import('../config/database');
  const now = new Date();
  const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  await db.tenantMetrics.upsert({
    where: { tenantId_billingPeriod: { tenantId, billingPeriod } },
    update: { rateLimitBreaches: { increment: 1 } },
    create: { tenantId, billingPeriod, rateLimitBreaches: 1 },
  }).catch(err => console.error('[RateLimit] Breach record error:', err));
}