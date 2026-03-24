

import { PrismaClient } from '@prisma/client';
import { generateApiKey, hashApiKey, extractKeyPrefix, computeAuditChainHash, GENESIS_HASH } from '../src/utils/hash';

const db = new PrismaClient();
async function createUserWithKey(params: {
  tenantId: string;
  email: string;
  name: string;
  role: 'OWNER' | 'MEMBER';
}): Promise<{ userId: string; apiKeyId: string; rawKey: string | null }> {
  const user = await db.user.create({
    data: {
      email: params.email,
      name: params.name,
      role: params.role,
      tenantId: params.tenantId,
    },
  });

  if (params.role === 'OWNER') {
    const rawKey = generateApiKey();
    const keyHash = await hashApiKey(rawKey);
    const keyPrefix = extractKeyPrefix(rawKey);

    const apiKey = await db.apiKey.create({
      data: {
        keyHash,
        keyPrefix,
        userId: user.id,
        tenantId: params.tenantId,
        isActive: true,
      },
    });

    return { userId: user.id, apiKeyId: apiKey.id, rawKey };
  }

  const rawKey = generateApiKey();
  const keyHash = await hashApiKey(rawKey);
  const keyPrefix = extractKeyPrefix(rawKey);

  const apiKey = await db.apiKey.create({
    data: {
      keyHash,
      keyPrefix,
      userId: user.id,
      tenantId: params.tenantId,
      isActive: true,
    },
  });

  return { userId: user.id, apiKeyId: apiKey.id, rawKey };
}
async function seedAuditChain(params: {
  tenantId: string;
  userId: string;
  apiKeyId: string;
  entries: Array<{
    action: string;
    resourceType: string;
    resourceId?: string;
    previousValue?: Record<string, unknown>;
    newValue?: Record<string, unknown>;
    ipAddress?: string;
  }>;
}): Promise<void> {
  let previousHash = GENESIS_HASH;
  const now = new Date();

  for (let i = 0; i < params.entries.length; i++) {
    const entry = params.entries[i];
    const { v4: uuidv4 } = await import('uuid');

    const newId = uuidv4();
    const createdAt = new Date(now.getTime() + i * 1000);

    const entryContent: Record<string, unknown> = {
      id: newId,
      tenantId: params.tenantId,
      userId: params.userId,
      apiKeyId: params.apiKeyId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      previousValue: entry.previousValue ?? null,
      newValue: entry.newValue ?? null,
      ipAddress: entry.ipAddress ?? null,
      createdAt: createdAt.toISOString(),
    };

    const chainHash = computeAuditChainHash(entryContent, previousHash);

    await db.auditLog.create({
      data: {
        id: newId,
        tenantId: params.tenantId,
        userId: params.userId,
        apiKeyId: params.apiKeyId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        previousValue: (entry.previousValue as any) ?? undefined,
        newValue: (entry.newValue as any) ?? undefined,
        ipAddress: entry.ipAddress ?? '127.0.0.1',
        chainHash,
        createdAt,
      },
    });

    previousHash = chainHash;
  }
}
async function main(): Promise<void> {
  console.log(' Starting database seed...\n');
  await db.emailLog.deleteMany();
  await db.tenantMetrics.deleteMany();
  await db.endpointMetric.deleteMany();
  await db.requestLog.deleteMany();

  await db.$executeRaw`ALTER TABLE audit_logs DISABLE TRIGGER audit_log_immutability_guard`;
  await db.auditLog.deleteMany();
  await db.apiKey.deleteMany();
  await db.user.deleteMany();
  await db.tenant.deleteMany();
  await db.$executeRaw`ALTER TABLE audit_logs ENABLE TRIGGER audit_log_immutability_guard`;
  console.log(' Cleaned existing data\n');

  const acme = await db.tenant.create({ data: { name: 'Acme Corp' } });
  console.log(` Created tenant: Acme Corp (${acme.id})`);

  const acmeOwner  = await createUserWithKey({ tenantId: acme.id, email: 'owner@acme.com',   name: 'Alice Owner',  role: 'OWNER' });
  const acmeMember1 = await createUserWithKey({ tenantId: acme.id, email: 'member1@acme.com', name: 'Bob Member',   role: 'MEMBER' });
  const acmeMember2 = await createUserWithKey({ tenantId: acme.id, email: 'member2@acme.com', name: 'Carol Member', role: 'MEMBER' });

  console.log('\n Acme Corp credentials (save these  never shown again):');
  console.log(`  Owner  API Key   ${acmeOwner.rawKey}`);
  console.log(`  Member1 API Key  ${acmeMember1.rawKey}`);
  console.log(`  Member2 API Key  ${acmeMember2.rawKey}`);

  await seedAuditChain({
    tenantId: acme.id,
    userId: acmeOwner.userId,
    apiKeyId: acmeOwner.apiKeyId,
    entries: [
      { action: 'TENANT_CREATED',  resourceType: 'TENANT',  resourceId: acme.id,            newValue: { name: 'Acme Corp' } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: acmeOwner.userId,    newValue: { email: 'owner@acme.com',   role: 'OWNER'  } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: acmeMember1.userId,  newValue: { email: 'member1@acme.com', role: 'MEMBER' } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: acmeMember2.userId,  newValue: { email: 'member2@acme.com', role: 'MEMBER' } },
      { action: 'API_KEY_CREATED', resourceType: 'API_KEY', resourceId: acmeOwner.apiKeyId,  newValue: { keyPrefix: 'vgk_seed01' } },
      { action: 'RESOURCE_CREATED',resourceType: 'RESOURCE',resourceId: 'res-001',           newValue: { name: 'First Resource', status: 'active' } },
      { action: 'RESOURCE_UPDATED',resourceType: 'RESOURCE',resourceId: 'res-001',           previousValue: { status: 'active' }, newValue: { status: 'archived' } },
      { action: 'USER_UPDATED',    resourceType: 'USER',    resourceId: acmeMember1.userId,  previousValue: { name: 'Bob Member' }, newValue: { name: 'Bob Updated' } },
      { action: 'RESOURCE_CREATED',resourceType: 'RESOURCE',resourceId: 'res-002',           newValue: { name: 'Second Resource' } },
      { action: 'API_KEY_CREATED', resourceType: 'API_KEY', resourceId: acmeMember1.apiKeyId,newValue: { keyPrefix: 'vgk_seed02' } },
      { action: 'RESOURCE_DELETED',resourceType: 'RESOURCE',resourceId: 'res-002',           previousValue: { name: 'Second Resource' } },
      { action: 'USER_UPDATED',    resourceType: 'USER',    resourceId: acmeMember2.userId,  previousValue: { role: 'MEMBER' }, newValue: { role: 'OWNER' } },
    ],
  });
  console.log('\n Seeded 12 audit log entries for Acme Corp (valid chain)');

  const globex = await db.tenant.create({ data: { name: 'Globex Inc' } });
  console.log(`\n Created tenant: Globex Inc (${globex.id})`);

  const globexOwner  = await createUserWithKey({ tenantId: globex.id, email: 'owner@globex.com',   name: 'Dave Owner',  role: 'OWNER' });
  const globexMember1 = await createUserWithKey({ tenantId: globex.id, email: 'member1@globex.com', name: 'Eve Member',  role: 'MEMBER' });
  const globexMember2 = await createUserWithKey({ tenantId: globex.id, email: 'member2@globex.com', name: 'Frank Member',role: 'MEMBER' });

  console.log('\n Globex Inc credentials (save these  never shown again):');
  console.log(`  Owner  API Key   ${globexOwner.rawKey}`);
  console.log(`  Member1 API Key  ${globexMember1.rawKey}`);
  console.log(`  Member2 API Key  ${globexMember2.rawKey}`);

  await seedAuditChain({
    tenantId: globex.id,
    userId: globexOwner.userId,
    apiKeyId: globexOwner.apiKeyId,
    entries: [
      { action: 'TENANT_CREATED',  resourceType: 'TENANT',  resourceId: globex.id,            newValue: { name: 'Globex Inc' } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: globexOwner.userId,   newValue: { email: 'owner@globex.com', role: 'OWNER' } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: globexMember1.userId, newValue: { email: 'member1@globex.com', role: 'MEMBER' } },
      { action: 'USER_INVITED',    resourceType: 'USER',    resourceId: globexMember2.userId, newValue: { email: 'member2@globex.com', role: 'MEMBER' } },
      { action: 'API_KEY_CREATED', resourceType: 'API_KEY', resourceId: globexOwner.apiKeyId, newValue: { keyPrefix: 'vgk_seed03' } },
      { action: 'RESOURCE_CREATED',resourceType: 'RESOURCE',resourceId: 'res-g01',            newValue: { name: 'Globex Resource A' } },
      { action: 'RESOURCE_UPDATED',resourceType: 'RESOURCE',resourceId: 'res-g01',            previousValue: { name: 'Globex Resource A' }, newValue: { name: 'Globex Resource A v2' } },
      { action: 'USER_UPDATED',    resourceType: 'USER',    resourceId: globexMember1.userId, previousValue: { name: 'Eve Member' }, newValue: { name: 'Eve Senior' } },
      { action: 'RESOURCE_CREATED',resourceType: 'RESOURCE',resourceId: 'res-g02',            newValue: { name: 'Globex Resource B' } },
      { action: 'API_KEY_ROTATED', resourceType: 'API_KEY', resourceId: globexOwner.apiKeyId, previousValue: { keyPrefix: 'vgk_seed03' }, newValue: { keyPrefix: 'vgk_seed04' } },
    ],
  });
  console.log(' Seeded 10 audit log entries for Globex Inc (valid chain)');
  const now = new Date();
  const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  await db.tenantMetrics.createMany({
    data: [
      { tenantId: acme.id,   billingPeriod, totalRequests: 850, rateLimitBreaches: 3 },
      { tenantId: globex.id, billingPeriod, totalRequests: 420, rateLimitBreaches: 1 },
    ],
  });
  console.log('\n Seeded tenant metrics (rate limit scenarios)');
  await db.endpointMetric.createMany({
    data: [
      { tenantId: acme.id,   billingPeriod, endpoint: 'GET:/api/v1/users',       count: 320 },
      { tenantId: acme.id,   billingPeriod, endpoint: 'POST:/api/v1/users',      count: 45 },
      { tenantId: acme.id,   billingPeriod, endpoint: 'GET:/api/v1/audit',        count: 180 },
      { tenantId: acme.id,   billingPeriod, endpoint: 'POST:/api/v1/api-keys',   count: 30 },
      { tenantId: acme.id,   billingPeriod, endpoint: 'GET:/api/v1/tenants/me',  count: 275 },
      { tenantId: globex.id, billingPeriod, endpoint: 'GET:/api/v1/users',       count: 200 },
      { tenantId: globex.id, billingPeriod, endpoint: 'POST:/api/v1/users',      count: 28 },
      { tenantId: globex.id, billingPeriod, endpoint: 'GET:/api/v1/audit',        count: 112 },
      { tenantId: globex.id, billingPeriod, endpoint: 'POST:/api/v1/api-keys/rotate', count: 15 },
      { tenantId: globex.id, billingPeriod, endpoint: 'GET:/api/v1/tenants/me',  count: 65 },
    ],
  });
  console.log(' Seeded endpoint metrics (requests by endpoint)');

  console.log('\n');
  console.log('  SEED COMPLETE  Copy the API keys above into Postman');
  console.log('\n');
  console.log('Tenant Isolation Test:');
  console.log('  Use Acme Owner key  GET /api/v1/users  should see ONLY Acme users');
  console.log('  Use Globex Owner key  GET /api/v1/users  should see ONLY Globex users\n');
  console.log('Audit Chain Verification:');
  console.log('  GET /api/v1/audit/verify  should return { isIntact: true }\n');
}
main()
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
