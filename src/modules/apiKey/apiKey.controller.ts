import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { createApiKey, rotateApiKey, listApiKeys, revokeApiKey } from './apiKey.service';
import { sendSuccess } from '../../utils/response';
import { BadRequestError } from '../../utils/errors';
import type { AuthenticatedRequest } from '../../types';
export async function createApiKeyHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, userId, apiKeyId, ipAddress } = (req as AuthenticatedRequest).tenant;

    const result = await createApiKey({
      tenantId,
      userId,
      callerApiKeyId: apiKeyId,
      callerIp: ipAddress,
    });

    sendSuccess(res, {
      ...result,
      warning: 'Store this key securely. It will never be shown again.',
    }, 201);
  } catch (err) {
    next(err);
  }
}
const rotateSchema = z.object({
  userId: z.string().uuid().optional(), 
}).strict();

export async function rotateApiKeyHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const caller = (req as AuthenticatedRequest).tenant;

    const parse = rotateSchema.safeParse(req.body);
    if (!parse.success) throw new BadRequestError('Invalid request body', parse.error.errors);

    const targetUserId = parse.data.userId ?? caller.userId;

    const result = await rotateApiKey({
      tenantId: caller.tenantId,
      userId: targetUserId,
      callerUserId: caller.userId,
      callerApiKeyId: caller.apiKeyId,
      callerIp: caller.ipAddress,
    });

    sendSuccess(res, {
      ...result,
      warning: 'Store this new key securely. Your old key will expire in 15 minutes.',
    });
  } catch (err) {
    next(err);
  }
}
export async function listApiKeysHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId } = (req as AuthenticatedRequest).tenant;
    const keys = await listApiKeys(tenantId);
    sendSuccess(res, keys);
  } catch (err) {
    next(err);
  }
}
export async function revokeApiKeyHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, userId, apiKeyId, ipAddress } = (req as AuthenticatedRequest).tenant;

    await revokeApiKey({
      keyId: req.params.keyId,
      tenantId,
      callerUserId: userId,
      callerApiKeyId: apiKeyId,
      callerIp: ipAddress,
    });

    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
