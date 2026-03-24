-- DropIndex
DROP INDEX "audit_logs_tenantId_createdAt_idx";

-- DropIndex
DROP INDEX "request_logs_createdAt_idx";

-- AlterTable
ALTER TABLE "api_keys" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "email_logs" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "request_logs" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tenant_metrics" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tenants" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "users" ALTER COLUMN "id" DROP DEFAULT;

-- CreateTable
CREATE TABLE "endpoint_metrics" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "billingPeriod" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "endpoint_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "endpoint_metrics_tenantId_billingPeriod_idx" ON "endpoint_metrics"("tenantId", "billingPeriod");

-- CreateIndex
CREATE UNIQUE INDEX "endpoint_metrics_tenantId_billingPeriod_endpoint_key" ON "endpoint_metrics"("tenantId", "billingPeriod", "endpoint");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_createdAt_idx" ON "audit_logs"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "request_logs_createdAt_idx" ON "request_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "endpoint_metrics" ADD CONSTRAINT "endpoint_metrics_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
