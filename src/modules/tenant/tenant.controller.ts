import { Request, Response, NextFunction } from 'express';
import { getTenant } from './tenant.service';
import { sendSuccess } from '../../utils/response';
import type { AuthenticatedRequest } from '../../types';
export async function getMyTenant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId } = (req as AuthenticatedRequest).tenant;
    const tenant = await getTenant(tenantId, tenantId);
    sendSuccess(res, tenant);
  } catch (err) {
    next(err);
  }
}
