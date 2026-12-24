-- Only adds columns, so the previous version of the API keeps working.

-- AlterTable
ALTER TABLE "MenuCategory" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv';

