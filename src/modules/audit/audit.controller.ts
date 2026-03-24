

import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { queryAuditLogs, verifyAuditChain } from './audit.service';
import { sendSuccess } from '../../utils/response';
import { BadRequestError } from '../../utils/errors';
import type { AuthenticatedRequest } from '../../types';
const queryAuditSchema = z.object({
  userId:       z.string().uuid('userId must be a valid UUID').optional(),
  action:       z.string().optional(),
  resourceType: z.string().optional(),
  startDate:    z.string().datetime({ message: 'startDate must be ISO 8601' }).optional(),
  endDate:      z.string().datetime({ message: 'endDate must be ISO 8601' }).optional(),
  cursor:       z.string().optional(),          
  limit:        z.coerce.number().int().min(1).max(100).default(20),
}).strict(); 
export async function listAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenantReq = req as AuthenticatedRequest;

    const parseResult = queryAuditSchema.safeParse(req.query);
    if (!parseResult.success) {
      throw new BadRequestError('Invalid query parameters', parseResult.error.errors);
    }

    const { userId, action, resourceType, startDate, endDate, cursor, limit } = parseResult.data;

    const { items, hasNextPage, nextCursor } = await queryAuditLogs({
      tenantId: tenantReq.tenant.tenantId,
      userId,
      action: action as any,
      resourceType: resourceType as any,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate:   endDate   ? new Date(endDate)   : undefined,
      cursor,
      limit,
    });

    sendSuccess(res, items, 200, {
      pagination: {
        hasNextPage,
        nextCursor,
        limit,
      },
    });
  } catch (err) {
    next(err);
  }
}
export async function verifyChain(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenantReq = req as AuthenticatedRequest;

    const result = await verifyAuditChain(tenantReq.tenant.tenantId);

    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
