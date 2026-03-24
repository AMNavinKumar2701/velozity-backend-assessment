

import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { inviteUser, listUsers, getUserById, updateUser, deleteUser } from './user.service';
import { sendSuccess } from '../../utils/response';
import { BadRequestError } from '../../utils/errors';
import { buildPaginationMeta, encodeCursor } from '../../utils/response';
import type { AuthenticatedRequest } from '../../types';

const inviteUserSchema = z.object({
  email: z.string().email('Must be a valid email address'),
  name:  z.string().min(1, 'Name is required').max(100),
  role:  z.enum(['OWNER', 'MEMBER']).default('MEMBER'),
}).strict();

const updateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(['OWNER', 'MEMBER']).optional(),
}).strict().refine(
  data => Object.keys(data).length > 0,
  { message: 'At least one field (name or role) must be provided' }
);

const listUsersSchema = z.object({
  cursor: z.string().optional(),
  limit:  z.coerce.number().int().min(1).max(100).default(20),
}).strict();
export async function inviteUserHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, userId, apiKeyId, ipAddress } = (req as AuthenticatedRequest).tenant;

    const parse = inviteUserSchema.safeParse(req.body);
    if (!parse.success) throw new BadRequestError('Validation failed', parse.error.errors);

    const user = await inviteUser({
      tenantId,
      callerUserId: userId,
      callerApiKeyId: apiKeyId,
      callerIp: ipAddress,
      ...parse.data,
    });

    sendSuccess(res, user, 201);
  } catch (err) {
    next(err);
  }
}
export async function listUsersHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId } = (req as AuthenticatedRequest).tenant;

    const parse = listUsersSchema.safeParse(req.query);
    if (!parse.success) throw new BadRequestError('Invalid query params', parse.error.errors);

    const { cursor, limit } = parse.data;
    const users = await listUsers({ tenantId, cursor, limit });

    const hasNextPage = users.length > limit;
    const page = hasNextPage ? users.slice(0, limit) : users;
    const nextCursor = hasNextPage
      ? encodeCursor(page[page.length - 1].createdAt.toISOString())
      : null;

    sendSuccess(res, page, 200, {
      pagination: { hasNextPage, nextCursor, limit },
    });
  } catch (err) {
    next(err);
  }
}
export async function getUserHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId } = (req as AuthenticatedRequest).tenant;
    const user = await getUserById(req.params.userId, tenantId);
    sendSuccess(res, user);
  } catch (err) {
    next(err);
  }
}
export async function updateUserHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, userId, apiKeyId, ipAddress } = (req as AuthenticatedRequest).tenant;

    const parse = updateUserSchema.safeParse(req.body);
    if (!parse.success) throw new BadRequestError('Validation failed', parse.error.errors);

    const updated = await updateUser({
      userId: req.params.userId,
      tenantId,
      callerUserId: userId,
      callerApiKeyId: apiKeyId,
      callerIp: ipAddress,
      updates: parse.data,
    });

    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
export async function deleteUserHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, userId, apiKeyId, ipAddress } = (req as AuthenticatedRequest).tenant;

    await deleteUser({
      userId: req.params.userId,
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
