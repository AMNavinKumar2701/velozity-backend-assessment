

import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';
import { verifyApiKey } from '../utils/hash';
import { UnauthorizedError, ForbiddenError } from '../utils/errors';
import type { AuthenticatedRequest, TenantContext, UserRole } from '../types';
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Authorization header missing or invalid format. Use: Bearer <api-key>');
    }

    const rawKey = authHeader.split(' ')[1];

    if (!rawKey || !rawKey.startsWith('vgk_') || rawKey.length < 20) {
      throw new UnauthorizedError('Invalid API key format');
    }
    const keyPrefix = rawKey.substring(0, 12);

    const candidates = await db.apiKey.findMany({
      where: {
        keyPrefix,
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } }, 
        ],
      },
      include: {
        user: {
          select: {
            id: true,
            tenantId: true,
            role: true,
          },
        },
      },
    });
    let matchedKey: (typeof candidates)[0] | null = null;

    for (const candidate of candidates) {
      const isMatch = await verifyApiKey(rawKey, candidate.keyHash);
      if (isMatch) {
        matchedKey = candidate;
        break; 
      }
    }

    if (!matchedKey) {
      throw new UnauthorizedError('Invalid API key');
    }
    db.apiKey.update({
      where: { id: matchedKey.id },
      data: { lastUsedAt: new Date() },
    }).catch(err => console.error('[Auth] Failed to update lastUsedAt:', err));
    const tenantReq = req as AuthenticatedRequest;
    tenantReq.tenant = {
      tenantId: matchedKey.user.tenantId,
      userId: matchedKey.user.id,
      apiKeyId: matchedKey.id,
      role: matchedKey.user.role as UserRole,
      ipAddress: getClientIp(req),
    };

    next();
  } catch (err) {
    next(err); 
  }
}
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const tenantReq = req as AuthenticatedRequest;

    if (!tenantReq.tenant) {
      return next(new UnauthorizedError('Authentication required'));
    }

    if (!allowedRoles.includes(tenantReq.tenant.role)) {
      return next(
        new ForbiddenError(
          `This action requires one of these roles: ${allowedRoles.join(', ')}. ` +
          `Your role is: ${tenantReq.tenant.role}`
        )
      );
    }

    next();
  };
}
import { config } from '../config/env';

export function authenticateInternal(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Internal API key required'));
  }

  const presentedKey = authHeader.split(' ')[1];

  if (presentedKey !== config.INTERNAL_API_KEY) {
    return next(new UnauthorizedError('Invalid internal API key'));
  }

  next();
}
function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return Array.isArray(forwarded)
      ? forwarded[0].split(',')[0].trim()
      : forwarded.split(',')[0].trim();
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }

  return req.socket.remoteAddress ?? 'unknown';
}
