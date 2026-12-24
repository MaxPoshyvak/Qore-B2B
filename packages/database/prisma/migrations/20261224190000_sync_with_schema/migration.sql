-- Brings the migration history up to date with changes that were made with `prisma db push`.
-- For new, empty databases. An existing database already has all of this: mark the migration
-- as applied instead of running it, see docs/database-migrations.md.

-- CreateEnum
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('pending', 'succeeded', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "SplitType" AS ENUM ('full', 'equal', 'by_item', 'custom');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('published', 'flagged');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'partially_paid';

-- AlterEnum
ALTER TYPE "ReservationStatus" ADD VALUE 'completed';

-- DropForeignKey
ALTER TABLE "Feedback" DROP CONSTRAINT "Feedback_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "HappyHourRule" DROP CONSTRAINT "HappyHourRule_tenantId_fkey";

-- AlterTable
ALTER TABLE "CartSession" ADD COLUMN     "isTakeaway" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "tableId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN     "guestName" TEXT,
ADD COLUMN     "status" "FeedbackStatus" NOT NULL DEFAULT 'published';

-- AlterTable
ALTER TABLE "HappyHourRule" DROP COLUMN "categoryIds",
DROP COLUMN "discountPct",
DROP COLUMN "itemIds",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
ADD COLUMN     "discountValue" DOUBLE PRECISION NOT NULL,
ADD COLUMN     "name" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
DROP COLUMN "daysOfWeek",
ADD COLUMN     "daysOfWeek" INTEGER[];

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paidAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "paymentMethod" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "lockedBySessionId" TEXT,
ADD COLUMN     "paymentTransactionId" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "stripePriceId" TEXT,
ADD COLUMN     "subscriptionStatus" TEXT DEFAULT 'active';

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'USD',
ADD COLUMN     "kdsPin" TEXT,
ADD COLUMN     "kdsToken" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifyExpiresAt" TIMESTAMP(3),
ADD COLUMN     "emailVerifyOtp" TEXT,
ADD COLUMN     "emailVerifyToken" TEXT,
ADD COLUMN     "isEmailVerified" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "guestSessionId" TEXT,
    "guestName" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "tipAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "totalCharged" DECIMAL(65,30) NOT NULL,
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'pending',
    "splitType" "SplitType" NOT NULL DEFAULT 'full',
    "splitPayerCount" INTEGER,
    "stripeSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedbackDigest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "overallSentiment" TEXT NOT NULL,
    "sentimentScore" INTEGER NOT NULL,
    "topics" JSONB NOT NULL,
    "strengths" TEXT[],
    "improvements" TEXT[],
    "actionableTip" TEXT NOT NULL,
    "reviewCount" INTEGER NOT NULL,
    "averageRating" DOUBLE PRECISION NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedbackDigest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformTrafficLog" (
    "id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "referrer" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformTrafficLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_HappyHourRuleToMenuCategory" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_HappyHourRuleToMenuCategory_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_HappyHourRuleToMenuItem" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_HappyHourRuleToMenuItem_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_token_key" ON "PasswordResetToken"("token");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_stripeSessionId_key" ON "PaymentTransaction"("stripeSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_stripePaymentIntentId_key" ON "PaymentTransaction"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_orderId_idx" ON "PaymentTransaction"("orderId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_tenantId_idx" ON "PaymentTransaction"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedbackDigest_tenantId_key" ON "FeedbackDigest"("tenantId");

-- CreateIndex
CREATE INDEX "FeedbackDigest_tenantId_contentHash_idx" ON "FeedbackDigest"("tenantId", "contentHash");

-- CreateIndex
CREATE INDEX "PlatformTrafficLog_path_idx" ON "PlatformTrafficLog"("path");

-- CreateIndex
CREATE INDEX "PlatformTrafficLog_createdAt_idx" ON "PlatformTrafficLog"("createdAt");

-- CreateIndex
CREATE INDEX "PlatformTrafficLog_visitorId_idx" ON "PlatformTrafficLog"("visitorId");

-- CreateIndex
CREATE INDEX "_HappyHourRuleToMenuCategory_B_index" ON "_HappyHourRuleToMenuCategory"("B");

-- CreateIndex
CREATE INDEX "_HappyHourRuleToMenuItem_B_index" ON "_HappyHourRuleToMenuItem"("B");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_stripeCustomerId_key" ON "Tenant"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantSettings_kdsToken_key" ON "TenantSettings"("kdsToken");

-- CreateIndex
CREATE UNIQUE INDEX "User_emailVerifyToken_key" ON "User"("emailVerifyToken");

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_paymentTransactionId_fkey" FOREIGN KEY ("paymentTransactionId") REFERENCES "PaymentTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HappyHourRule" ADD CONSTRAINT "HappyHourRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackDigest" ADD CONSTRAINT "FeedbackDigest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_HappyHourRuleToMenuCategory" ADD CONSTRAINT "_HappyHourRuleToMenuCategory_A_fkey" FOREIGN KEY ("A") REFERENCES "HappyHourRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_HappyHourRuleToMenuCategory" ADD CONSTRAINT "_HappyHourRuleToMenuCategory_B_fkey" FOREIGN KEY ("B") REFERENCES "MenuCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_HappyHourRuleToMenuItem" ADD CONSTRAINT "_HappyHourRuleToMenuItem_A_fkey" FOREIGN KEY ("A") REFERENCES "HappyHourRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_HappyHourRuleToMenuItem" ADD CONSTRAINT "_HappyHourRuleToMenuItem_B_fkey" FOREIGN KEY ("B") REFERENCES "MenuItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

