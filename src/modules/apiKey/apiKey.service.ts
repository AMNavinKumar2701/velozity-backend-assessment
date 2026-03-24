

import { db } from '../../config/database';
import { generateApiKey, hashApiKey, extractKeyPrefix } from '../../utils/hash';
import { createAuditLog } from '../audit/audit.service';
import { emailService } from '../email/email.service';
import { NotFoundError } from '../../utils/errors';
export async function createApiKey(params: {
  tenantId: string;
  userId: string;
  callerApiKeyId: string;
  callerIp: string;
}): Promise<{ id: string; rawKey: string; keyPrefix: string; createdAt: Date }> {

  const rawKey = generateApiKey();
  const keyPrefix = extractKeyPrefix(rawKey);

  const keyHash = await hashApiKey(rawKey);

  const apiKey = await db.apiKey.create({
    data: {
      keyHash,
      keyPrefix,
      userId: params.userId,
      tenantId: params.tenantId,
      isActive: true,
    },
    select: { id: true, keyPrefix: true, createdAt: true },
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.userId,
    apiKeyId: params.callerApiKeyId,
    action: 'API_KEY_CREATED',
    resourceType: 'API_KEY',
    resourceId: apiKey.id,
    newValue: { keyPrefix, createdAt: apiKey.createdAt },
    ipAddress: params.callerIp,
  });

  return { id: apiKey.id, rawKey, keyPrefix, createdAt: apiKey.createdAt };
}
export async function rotateApiKey(params: {
  tenantId: string;
  userId: string;          
  callerUserId: string;    
  callerApiKeyId: string;
  callerIp: string;
}): Promise<{ id: string; rawKey: string; keyPrefix: string }> {

  const existingKey = await db.apiKey.findFirst({
    where: {
      userId: params.userId,
      tenantId: params.tenantId, 
      isActive: true,
      expiresAt: null,           
    },
    include: {
      user: { select: { name: true, email: true } },
    },
  });

  const tenant = await db.tenant.findUnique({
    where: { id: params.tenantId },
    select: { name: true },
  });

  const caller = await db.user.findFirst({
    where: { id: params.callerUserId, tenantId: params.tenantId },
    select: { name: true },
  });
  const GRACE_PERIOD_MS = 15 * 60 * 1000; 
  const expiresAt = new Date(Date.now() + GRACE_PERIOD_MS);

  if (existingKey) {
    await db.apiKey.update({
      where: { id: existingKey.id },
      data: { expiresAt }, 
    });
  }
  const rawKey = generateApiKey();
  const keyPrefix = extractKeyPrefix(rawKey);
  const keyHash = await hashApiKey(rawKey);

  const newKey = await db.apiKey.create({
    data: {
      keyHash,
      keyPrefix,
      userId: params.userId,
      tenantId: params.tenantId,
      isActive: true,
    },
    select: { id: true, keyPrefix: true },
  });
  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.callerUserId,
    apiKeyId: params.callerApiKeyId,
    action: 'API_KEY_ROTATED',
    resourceType: 'API_KEY',
    resourceId: newKey.id,
    previousValue: existingKey ? { keyPrefix: existingKey.keyPrefix, expiresAt: expiresAt.toISOString() } : null as any,
    newValue: { keyPrefix, isActive: true },
    ipAddress: params.callerIp,
  });
  if (existingKey?.user) {
    await emailService.queueApiKeyRotated({
      tenantId: params.tenantId,
      tenantName: tenant?.name ?? 'your organisation',
      ownerEmail: existingKey.user.email,
      ownerName: existingKey.user.name,
      keyPrefix: existingKey.keyPrefix,
      rotatedBy: caller?.name ?? 'an administrator',
    });
  }

  return { id: newKey.id, rawKey, keyPrefix };
}
export async function listApiKeys(tenantId: string) {
  return db.apiKey.findMany({
    where: { tenantId }, 
    select: {
      id: true,
      keyPrefix: true,
      isActive: true,
      expiresAt: true,
      createdAt: true,
      lastUsedAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}
export async function revokeApiKey(params: {
  keyId: string;
  tenantId: string;
  callerUserId: string;
  callerApiKeyId: string;
  callerIp: string;
}) {
  const existing = await db.apiKey.findFirst({
    where: { id: params.keyId, tenantId: params.tenantId },
    select: { id: true, keyPrefix: true },
  });

  if (!existing) throw new NotFoundError('API key not found');

  await db.apiKey.update({
    where: { id: params.keyId },
    data: { isActive: false },
  });

  await createAuditLog({
    tenantId: params.tenantId,
    userId: params.callerUserId,
    apiKeyId: params.callerApiKeyId,
    action: 'API_KEY_DELETED',
    resourceType: 'API_KEY',
    resourceId: params.keyId,
    previousValue: { keyPrefix: existing.keyPrefix, isActive: true },
    newValue: { isActive: false },
    ipAddress: params.callerIp,
  });
}
