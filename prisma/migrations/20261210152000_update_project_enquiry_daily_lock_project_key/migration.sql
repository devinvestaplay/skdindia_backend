-- DropForeignKey
ALTER TABLE "ProjectEnquiryDailyLock" DROP CONSTRAINT "ProjectEnquiryDailyLock_projectId_fkey";

-- DropIndex
DROP INDEX "ProjectEnquiryDailyLock_siteId_projectId_normalizedPhone_bu_key";

-- AlterTable
ALTER TABLE "ProjectEnquiryDailyLock" ADD COLUMN     "projectKey" VARCHAR(200) NOT NULL,
ALTER COLUMN "projectId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "ProjectEnquiryDailyLock_projectId_idx" ON "ProjectEnquiryDailyLock"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectEnquiryDailyLock_siteId_projectKey_normalizedPhone_b_key" ON "ProjectEnquiryDailyLock"("siteId", "projectKey", "normalizedPhone", "businessDate");

-- AddForeignKey
ALTER TABLE "ProjectEnquiryDailyLock" ADD CONSTRAINT "ProjectEnquiryDailyLock_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
