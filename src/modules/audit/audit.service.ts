

import { db } from '../../config/database';
import { computeAuditChainHash, GENESIS_HASH } from '../../utils/hash';
import { decodeCursor, encodeCursor } from '../../utils/response';
import type { CreateAuditLogInput, AuditAction, AuditResourceType } from '../../types';
export async function createAuditLog(input: CreateAuditLogInput): Promise<void> {
  await db.$transaction(async (tx) => {
    const lastEntry = await tx.auditLog.findFirst({
      where: { tenantId: input.tenantId },
      orderBy: { createdAt: 'desc' },
      select: { chainHash: true },
    });

    const previousHash = lastEntry?.chainHash ?? GENESIS_HASH;
    const { v4: uuidv4 } = await import('uuid');
    const newId = uuidv4();
    const createdAt = new Date();

    const entryContent: Record<string, unknown> = {
      id: newId,
      tenantId: input.tenantId,
      userId: input.userId ?? null,
      apiKeyId: input.apiKeyId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      previousValue: input.previousValue ?? null,
      newValue: input.newValue ?? null,
      ipAddress: input.ipAddress ?? null,
      createdAt: createdAt.toISOString(), 
    };
    const chainHash = computeAuditChainHash(entryContent, previousHash);
    await tx.auditLog.create({
      data: {
        id: newId,
        tenantId: input.tenantId,
        userId: input.userId,
        apiKeyId: input.apiKeyId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        previousValue: input.previousValue ? input.previousValue as any : undefined,
        newValue: input.newValue ? input.newValue as any : undefined,
        ipAddress: input.ipAddress,
        chainHash,
        createdAt,
      },
    });
  });
}
export async function queryAuditLogs(params: {
  tenantId: string;
  userId?: string;
  action?: AuditAction;
  resourceType?: AuditResourceType;
  startDate?: Date;
  endDate?: Date;
  cursor?: string;        
  limit?: number;         
}): Promise<{
  items: object[];
  hasNextPage: boolean;
  nextCursor: string | null;
}> {
  const limit = Math.min(params.limit ?? 20, 100); 
  let cursorDate: Date | undefined;
  if (params.cursor) {
    const decoded = decodeCursor(params.cursor);
    if (decoded) {
      cursorDate = new Date(decoded);
    }
  }
  const where: Record<string, unknown> = {
    tenantId: params.tenantId,

    ...(params.userId ? { userId: params.userId } : {}),
    ...(params.action ? { action: params.action } : {}),
    ...(params.resourceType ? { resourceType: params.resourceType } : {}),

    ...(params.startDate || params.endDate ? {
      createdAt: {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      },
    } : {}),

    ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
  };

  const items = await db.auditLog.findMany({
    where: where as any,
    orderBy: { createdAt: 'desc' }, 
    take: limit + 1,
    select: {
      id: true,
      action: true,
      resourceType: true,
      resourceId: true,
      previousValue: true,
      newValue: true,
      ipAddress: true,
      chainHash: true,
      createdAt: true,
      userId: true,
      apiKeyId: true,
    },
  });

  const hasNextPage = items.length > limit;

  const page = hasNextPage ? items.slice(0, limit) : items;

  const nextCursor = hasNextPage && page.length > 0
    ? encodeCursor(page[page.length - 1].createdAt.toISOString())
    : null;

  return { items: page, hasNextPage, nextCursor };
}
export async function verifyAuditChain(tenantId: string): Promise<{
  isIntact: boolean;
  totalEntries: number;
  firstBrokenEntryId: string | null;
  verifiedAt: string;
}> {
  const allEntries = await db.auditLog.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      tenantId: true,
      userId: true,
      apiKeyId: true,
      action: true,
      resourceType: true,
      resourceId: true,
      previousValue: true,
      newValue: true,
      ipAddress: true,
      chainHash: true,    
      createdAt: true,
    },
  });

  let expectedPreviousHash = GENESIS_HASH;
  let firstBrokenEntryId: string | null = null;

  for (const entry of allEntries) {
    const entryContent: Record<string, unknown> = {
      id: entry.id,
      tenantId: entry.tenantId,
      userId: entry.userId ?? null,
      apiKeyId: entry.apiKeyId ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      previousValue: entry.previousValue ?? null,
      newValue: entry.newValue ?? null,
      ipAddress: entry.ipAddress ?? null,
      createdAt: entry.createdAt.toISOString(),
    };

    const expectedHash = computeAuditChainHash(entryContent, expectedPreviousHash);

    if (expectedHash !== entry.chainHash) {
      firstBrokenEntryId = entry.id;
      break;
    }

    expectedPreviousHash = entry.chainHash;
  }

  return {
    isIntact: firstBrokenEntryId === null,
    totalEntries: allEntries.length,
    firstBrokenEntryId,
    verifiedAt: new Date().toISOString(),
  };
}
