

import { Request, Response, NextFunction } from 'express';
import { AppError, RateLimitError } from '../utils/errors';
import { sendError } from '../utils/response';
import type { AuthenticatedRequest } from '../types';
export function globalErrorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    if (err instanceof RateLimitError) {
      const tenantReq = req as AuthenticatedRequest;
      if (tenantReq.tenant?.tenantId) {
        import('../middleware/rateLimiter').then(({ recordRateLimitBreach }) => {
          recordRateLimitBreach(tenantReq.tenant.tenantId).catch(console.error);
        });
      }
    }

    if (process.env.NODE_ENV !== 'production' || !err.isOperational) {
      console.error(`[${err.code}] ${err.message}`, {
        statusCode: err.statusCode,
        path: req.path,
        method: req.method,
        details: err.details,
      });
    }

    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }
  if (err.constructor.name === 'PrismaClientKnownRequestError') {
    const prismaErr = err as any;

    if (prismaErr.code === 'P2002') {
      sendError(res, 409, 'CONFLICT', 'A resource with this identifier already exists', {
        fields: prismaErr.meta?.target,
      });
      return;
    }

    if (prismaErr.code === 'P2025') {
      sendError(res, 404, 'NOT_FOUND', 'Resource not found');
      return;
    }
  }
  if (err.constructor.name === 'ZodError') {
    const zodErr = err as any;
    sendError(res, 400, 'VALIDATION_ERROR', 'Request validation failed', zodErr.errors);
    return;
  }
  console.error('[UNHANDLED ERROR]', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  sendError(
    res,
    500,
    'INTERNAL_ERROR',
    'An unexpected error occurred. Please try again later.'
  );
}
export function notFoundHandler(req: Request, res: Response): void {
  sendError(
    res,
    404,
    'NOT_FOUND',
    `Route not found: ${req.method} ${req.path}`
  );
}
export function responseTimeRecorder(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;

    import('../config/database').then(({ db }) => {
      db.requestLog.create({
        data: { responseTimeMs: Math.round(elapsedMs) },
      }).catch(() => {/* Silently ignore  logging failures shouldn't affect responses */});
    });
  });

  next();
}
