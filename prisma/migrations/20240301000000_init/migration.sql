-- prisma/migrations/20240301000000_init/migration.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Initial Migration: All tables + append-only audit log trigger
--
-- IMPORTANT ABOUT THIS FILE:
-- Prisma generates the CREATE TABLE SQL automatically from schema.prisma.
-- The trigger section below MUST be appended to the generated migration before
-- running `prisma migrate deploy`. It cannot be expressed in schema.prisma — 
-- it requires raw SQL and is the database-level enforcement of audit immutability.
--
-- After `prisma migrate dev --name init`, edit this file and add the trigger
-- SQL at the bottom, then commit both schema.prisma and migration.sql.
-- ─────────────────────────────────────────────────────────────────────────────

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'MEMBER');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'DEAD_LETTER');

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: tenants
-- Top-level isolation boundary — all other tables reference this via tenantId
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "tenants" (
    "id"        TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "name"      TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: users
-- Belongs to exactly one tenant; role determines permission level
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "users" (
    "id"        TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "email"     TEXT NOT NULL,
    "name"      TEXT NOT NULL,
    "role"      "Role" NOT NULL DEFAULT 'MEMBER',
    "tenantId"  TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: api_keys
-- Only the Argon2id hash is stored — the raw key is shown once at creation
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "api_keys" (
    "id"         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "keyHash"    TEXT NOT NULL,
    "keyPrefix"  TEXT NOT NULL,
    "userId"     TEXT NOT NULL,
    "tenantId"   TEXT NOT NULL,
    "isActive"   BOOLEAN NOT NULL DEFAULT true,
    "expiresAt"  TIMESTAMP(3),
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: audit_logs
-- APPEND-ONLY: the trigger below prevents UPDATE and DELETE on this table.
-- chainHash links each entry to the previous, forming a tamper-evident chain.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "audit_logs" (
    "id"            TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "tenantId"      TEXT NOT NULL,
    "userId"        TEXT,
    "apiKeyId"      TEXT,
    "action"        TEXT NOT NULL,
    "resourceType"  TEXT NOT NULL,
    "resourceId"    TEXT,
    "previousValue" JSONB,
    "newValue"      JSONB,
    "ipAddress"     TEXT,
    "chainHash"     TEXT NOT NULL,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: email_logs
-- Records every email job: recipient, template, status, attempt count
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "email_logs" (
    "id"           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "tenantId"     TEXT NOT NULL,
    "recipient"    TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "status"       "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "jobId"        TEXT,
    "error"        TEXT,
    "sentAt"       TIMESTAMP(3),
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: tenant_metrics
-- Per-tenant billing period usage aggregates (total requests, RL breaches)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "tenant_metrics" (
    "id"                TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "tenantId"          TEXT NOT NULL,
    "billingPeriod"     TEXT NOT NULL,
    "totalRequests"     INTEGER NOT NULL DEFAULT 0,
    "rateLimitBreaches" INTEGER NOT NULL DEFAULT 0,
    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"         TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tenant_metrics_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- CreateTable: request_logs
-- Rolling log of response times used by /health avg response time calculation
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE "request_logs" (
    "id"             TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "responseTimeMs" INTEGER NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "request_logs_pkey" PRIMARY KEY ("id")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Unique Constraints
-- ─────────────────────────────────────────────────────────────────────────────

-- Same email CAN exist across tenants; unique only within a tenant
CREATE UNIQUE INDEX "users_email_tenantId_key" ON "users"("email", "tenantId");

-- API key hash must be globally unique (it IS the key identity)
CREATE UNIQUE INDEX "api_keys_keyHash_key" ON "api_keys"("keyHash");

-- One metrics row per tenant per billing period
CREATE UNIQUE INDEX "tenant_metrics_tenantId_billingPeriod_key"
  ON "tenant_metrics"("tenantId", "billingPeriod");

-- ─────────────────────────────────────────────────────────────────────────────
-- Foreign Key Constraints
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "users"
  ADD CONSTRAINT "users_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "api_keys"
  ADD CONSTRAINT "api_keys_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "api_keys"
  ADD CONSTRAINT "api_keys_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "email_logs"
  ADD CONSTRAINT "email_logs_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tenant_metrics"
  ADD CONSTRAINT "tenant_metrics_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- Performance Indexes
-- ─────────────────────────────────────────────────────────────────────────────

-- Users: fast lookup by tenant (most queries start with WHERE tenantId = ?)
CREATE INDEX "users_tenantId_idx" ON "users"("tenantId");

-- API Keys: primary auth path — hash lookup + tenant scope
CREATE INDEX "api_keys_keyHash_idx" ON "api_keys"("keyHash");
CREATE INDEX "api_keys_tenantId_idx" ON "api_keys"("tenantId");

-- Audit Logs: all four required filter dimensions with cursor-pagination support
CREATE INDEX "audit_logs_tenantId_createdAt_idx" ON "audit_logs"("tenantId", "createdAt" DESC);
CREATE INDEX "audit_logs_tenantId_userId_idx"     ON "audit_logs"("tenantId", "userId");
CREATE INDEX "audit_logs_tenantId_action_idx"     ON "audit_logs"("tenantId", "action");
CREATE INDEX "audit_logs_tenantId_resourceType_idx" ON "audit_logs"("tenantId", "resourceType");

-- Email Logs: lookups by tenant
CREATE INDEX "email_logs_tenantId_idx" ON "email_logs"("tenantId");

-- Tenant Metrics: lookups by tenant
CREATE INDEX "tenant_metrics_tenantId_idx" ON "tenant_metrics"("tenantId");

-- Request Logs: time-window aggregate for /health endpoint
CREATE INDEX "request_logs_createdAt_idx" ON "request_logs"("createdAt" DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- AUDIT LOG IMMUTABILITY TRIGGER
-- ─────────────────────────────────────────────────────────────────────────────
--
-- PURPOSE:
-- This trigger is the authoritative enforcement of audit log append-only
-- behaviour. Application-level checks are a secondary defence only.
-- Even a DB admin (or compromised application) cannot modify or delete
-- audit entries without first dropping this trigger.
--
-- HOW IT WORKS:
-- PostgreSQL BEFORE triggers fire BEFORE the actual DML operation.
-- If the trigger function raises an exception, the operation is cancelled
-- and the transaction is rolled back — the change never reaches the table.
--
-- TRIGGER FUNCTION:
-- Returns TRIGGER and raises EXCEPTION unconditionally.
-- TG_OP is a PostgreSQL special variable containing 'UPDATE' or 'DELETE'.
-- ─────────────────────────────────────────────────────────────────────────────

-- Step 1: Create the trigger function
-- OR REPLACE allows re-running this migration safely (idempotent)
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Unconditionally reject any attempt to modify or delete audit entries.
  -- The ERRCODE 'restrict_violation' maps to SQLSTATE 23001.
  RAISE EXCEPTION
    'Audit log entries are immutable. Operation % on audit_logs is forbidden. '
    'The audit trail is append-only by design.',
    TG_OP  -- 'UPDATE' or 'DELETE' — included in error message for clarity
  USING ERRCODE = 'restrict_violation';

  -- Unreachable, but required syntax for BEFORE triggers
  RETURN NULL;
END;
$$;

-- Step 2: Attach the trigger to the audit_logs table
-- FOR EACH STATEMENT fires once per SQL statement (more efficient than FOR EACH ROW
-- because bulk deletes/updates are blocked with a single trigger invocation)
CREATE TRIGGER audit_log_immutability_guard
  BEFORE UPDATE OR DELETE
  ON audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_audit_log_modification();

-- ─────────────────────────────────────────────────────────────────────────────
-- VERIFICATION (run after migration to confirm trigger works):
--
--   -- This should raise: ERROR: Audit log entries are immutable...
--   UPDATE audit_logs SET action = 'TAMPERED' WHERE id = '00000000-0000-0000-0000-000000000000';
--
--   -- This should also raise the same error:
--   DELETE FROM audit_logs WHERE id = '00000000-0000-0000-0000-000000000000';
--
-- To TEMPORARILY disable (e.g., for the seed script if seeding bypasses the service):
--   ALTER TABLE audit_logs DISABLE TRIGGER audit_log_immutability_guard;
--   -- ... run seed ...
--   ALTER TABLE audit_logs ENABLE TRIGGER audit_log_immutability_guard;
-- ─────────────────────────────────────────────────────────────────────────────

-- ─────────────────────────────────────────────────────────────────────────────
-- NOTE: The seed script (prisma/seed.ts) disables the trigger before seeding
-- and re-enables it after, because it uses direct DB inserts (not the service).
-- This is safe because the seed script computes and stores correct chain hashes.
-- In production, NO code should ever disable this trigger.
-- ─────────────────────────────────────────────────────────────────────────────
