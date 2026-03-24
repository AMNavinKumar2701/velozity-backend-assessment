

import { Request, Response, NextFunction } from 'express';
import { db } from '../../config/database';
import { redis } from '../../config/redis';
import { getQueueDepth } from '../email/email.queue';
import { sendSuccess } from '../../utils/response';
import type { HealthCheckResponse } from '../../types';
export async function healthCheck(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const dbStatus = await checkDatabase();
    const redisStatus = await checkRedis();
    const queueStatus = await checkQueue();
    const avgResponseTime = await getAverageResponseTime();

    const allUp = dbStatus.status === 'up' && redisStatus.status === 'up' && queueStatus.status === 'up';
    const allDown = dbStatus.status === 'down' && redisStatus.status === 'down';

    const overallStatus: HealthCheckResponse['status'] = allUp
      ? 'healthy'
      : allDown ? 'unhealthy' : 'degraded';

    const response: HealthCheckResponse = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      services: {
        database: dbStatus,
        redis: redisStatus,
        queue: queueStatus,
      },
      performance: {
        avgResponseTimeMs: avgResponseTime,
      },
    };

    sendSuccess(res, response);
  } catch (err) {
    next(err);
  }
}
export async function getMetrics(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const now = new Date();
    const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const targetTenantId = req.query.tenantId as string | undefined;

    const metrics = await db.tenantMetrics.findMany({
      where: {
        billingPeriod,
        ...(targetTenantId ? { tenantId: targetTenantId } : {}),
      },
      include: {
        tenant: { select: { name: true } },
      },
      orderBy: { totalRequests: 'desc' },
    });

    const emailStats = await db.emailLog.groupBy({
      by: ['tenantId', 'status'],
      where: {
        createdAt: { gte: new Date(`${billingPeriod}-01`) },
        ...(targetTenantId ? { tenantId: targetTenantId } : {}),
      },
      _count: { id: true },
    });

    const endpointMetrics = await db.endpointMetric.findMany({
      where: {
        billingPeriod,
        ...(targetTenantId ? { tenantId: targetTenantId } : {}),
      },
      select: { tenantId: true, endpoint: true, count: true },
    });

    const endpointsByTenant = endpointMetrics.reduce<Record<string, Record<string, number>>>(
      (acc, em) => {
        if (!acc[em.tenantId]) acc[em.tenantId] = {};
        acc[em.tenantId][em.endpoint] = em.count;
        return acc;
      },
      {}
    );

    const emailStatsByTenant = emailStats.reduce<Record<string, { sent: number; failed: number; total: number }>>(
      (acc, stat) => {
        if (!acc[stat.tenantId]) acc[stat.tenantId] = { sent: 0, failed: 0, total: 0 };
        acc[stat.tenantId].total += stat._count.id;
        if (stat.status === 'SENT') acc[stat.tenantId].sent += stat._count.id;
        if (stat.status === 'DEAD_LETTER') acc[stat.tenantId].failed += stat._count.id;
        return acc;
      },
      {}
    );

    const enrichedMetrics = metrics.map(m => {
      const emailData = emailStatsByTenant[m.tenantId] ?? { sent: 0, failed: 0, total: 0 };
      const deliverySuccessRate = emailData.total > 0
        ? Math.round((emailData.sent / emailData.total) * 100)
        : 100; 

      return {
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        billingPeriod: m.billingPeriod,
        totalRequests: m.totalRequests,
        requestsByEndpoint: endpointsByTenant[m.tenantId] ?? {},
        rateLimitBreaches: m.rateLimitBreaches,
        email: {
          totalSent: emailData.sent,
          totalFailed: emailData.failed,
          deliverySuccessRate: `${deliverySuccessRate}%`,
        },
      };
    });

    sendSuccess(res, { billingPeriod, tenants: enrichedMetrics });
  } catch (err) {
    next(err);
  }
}

async function checkDatabase() {
  const start = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return { status: 'up' as const, latencyMs: Date.now() - start };
  } catch (err: any) {
    return { status: 'down' as const, error: err.message };
  }
}

async function checkRedis() {
  const start = Date.now();
  try {
    const result = await redis.ping();
    if (result !== 'PONG') throw new Error('Unexpected PING response');
    return { status: 'up' as const, latencyMs: Date.now() - start };
  } catch (err: any) {
    return { status: 'down' as const, error: err.message };
  }
}

async function checkQueue() {
  try {
    const depths = await getQueueDepth();
    return {
      status: 'up' as const,
      pending: depths.pending,
      active: depths.active,
      failed: depths.failed,
    };
  } catch (err: any) {
    return { status: 'down' as const, pending: 0, active: 0, failed: 0, error: err.message };
  }
}

async function getAverageResponseTime(): Promise<number> {
  const since = new Date(Date.now() - 60 * 1000);

  const result = await db.requestLog.aggregate({
    where: { createdAt: { gte: since } },
    _avg: { responseTimeMs: true },
  });

  return Math.round(result._avg.responseTimeMs ?? 0);
}
