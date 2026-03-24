

import { db } from '../../config/database';
import { createAuditLog } from '../audit/audit.service';
import { NotFoundError } from '../../utils/errors';
import type { CreateAuditLogInput } from '../../types';
export async function createTenant(params: {
  name: string;
  callerTenantId?: string;
  callerUserId?: string;
  callerIp?: string;
}): Promise<{ id: string; name: string; createdAt: Date }> {
  const tenant = await db.tenant.create({
    data: { name: params.name },
    select: { id: true, name: true, createdAt: true },
  });

  if (params.callerTenantId) {
    await createAuditLog({
      tenantId: params.callerTenantId,
      userId: params.callerUserId,
      action: 'TENANT_CREATED',
      resourceType: 'TENANT',
      resourceId: tenant.id,
      newValue: { id: tenant.id, name: tenant.name },
      ipAddress: params.callerIp,
    });
  }

  return tenant;
}
export async function getTenant(
  tenantId: string,
  requestingTenantId: string
): Promise<{ id: string; name: string; createdAt: Date; _count: { users: number; apiKeys: number } }> {
  if (tenantId !== requestingTenantId) {
    throw new NotFoundError('Tenant not found');
  }

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      name: true,
      createdAt: true,
      _count: {
        select: {
          users: true,
          apiKeys: { where: { isActive: true } },
        },
      },
    },
  });

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  return tenant as any;
}
