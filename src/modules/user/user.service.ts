

import { db } from '../../config/database';
import { createAuditLog } from '../audit/audit.service';
import { emailService } from '../email/email.service';
import { ConflictError, NotFoundError, ForbiddenError } from '../../utils/errors';
import { decodeCursor } from '../../utils/response';
export async function inviteUser(params: {
  tenantId: string;
  callerUserId: string;
  callerApiKeyId: string;
  callerIp: string;
  email: string;
  name: string;
  role: 'OWNER' | 'MEMBER';
}) {
  const existing = await db.user.findFirst({
    where: {
      email: params.email,
      tenantId: params.tenantId, 
    },
  });

  if (existing) {
    throw new ConflictError(`A user with email ${params.email} already exists in this organisation`);
  }

  const tenant = await db.tenant.findUnique({
    where: { id: params.tenantId },
    select: { name: true },
  });

  const user = await db.user.create({
    data: {
      email: params.email,
      name: params.name,
      role: params.role,
      tenantId: params.tenantId, 
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      tenantId: true,
      createdAt: true,
    },
  });

  await emailService.queueUserInvited({
    tenantId: params.tenantId,
    tenantName: tenant?.name ?? 'your organisation',
    recipientEmail: params.email,
    recipientName: params.name,
    role: params.role,
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.callerUserId,
    apiKeyId: params.callerApiKeyId,
    action: 'USER_INVITED',
    resourceType: 'USER',
    resourceId: user.id,
    newValue: { email: user.email, name: user.name, role: user.role },
    ipAddress: params.callerIp,
  });

  return user;
}
export async function listUsers(params: {
  tenantId: string;
  cursor?: string;
  limit: number;
}) {
  let cursorDate: Date | undefined;
  if (params.cursor) {
    const decoded = decodeCursor(params.cursor);
    if (decoded) cursorDate = new Date(decoded);
  }

  const users = await db.user.findMany({
    where: {
      tenantId: params.tenantId, 
      ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: params.limit + 1,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
    },
  });

  return users;
}
export async function getUserById(userId: string, tenantId: string) {
  const user = await db.user.findFirst({
    where: {
      id: userId,
      tenantId, 
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) throw new NotFoundError('User not found');
  return user;
}
export async function updateUser(params: {
  userId: string;
  tenantId: string;
  callerUserId: string;
  callerApiKeyId: string;
  callerIp: string;
  updates: { name?: string; role?: 'OWNER' | 'MEMBER' };
}) {
  const existing = await getUserById(params.userId, params.tenantId);

  if (params.updates.role === 'OWNER' && params.callerUserId === params.userId) {
    throw new ForbiddenError('You cannot change your own role');
  }

  const updated = await db.user.update({
    where: {
      id: params.userId,
      tenantId: params.tenantId, 
    },
    data: params.updates,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      updatedAt: true,
    },
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.callerUserId,
    apiKeyId: params.callerApiKeyId,
    action: 'USER_UPDATED',
    resourceType: 'USER',
    resourceId: params.userId,
    previousValue: { name: existing.name, role: existing.role },
    newValue: { name: updated.name, role: updated.role },
    ipAddress: params.callerIp,
  });

  return updated;
}
export async function deleteUser(params: {
  userId: string;
  tenantId: string;
  callerUserId: string;
  callerApiKeyId: string;
  callerIp: string;
}) {
  const existing = await getUserById(params.userId, params.tenantId);

  if (params.callerUserId === params.userId) {
    throw new ForbiddenError('You cannot delete your own account');
  }

  await db.apiKey.deleteMany({
    where: { userId: params.userId, tenantId: params.tenantId },
  });

  await db.user.delete({
    where: {
      id: params.userId,
      tenantId: params.tenantId,
    },
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.callerUserId,
    apiKeyId: params.callerApiKeyId,
    action: 'USER_DELETED',
    resourceType: 'USER',
    resourceId: params.userId,
    previousValue: { email: existing.email, name: existing.name, role: existing.role },
    ipAddress: params.callerIp,
  });
}
