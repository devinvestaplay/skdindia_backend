-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EnquirySource" ADD VALUE 'GENERAL_ENQUIRY';
ALTER TYPE "EnquirySource" ADD VALUE 'PROJECT_ENQUIRY';
ALTER TYPE "EnquirySource" ADD VALUE 'BROCHURE_DOWNLOAD';
ALTER TYPE "EnquirySource" ADD VALUE 'CONTACT_FORM';

-- AlterEnum
ALTER TYPE "EnquiryStatus" ADD VALUE 'FOLLOW_UP';

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "anonymizedAt" TIMESTAMP(3),
ADD COLUMN     "assignedToId" UUID,
ADD COLUMN     "brochureTitleSnapshot" VARCHAR(200),
ADD COLUMN     "followUpAt" TIMESTAMP(3),
ADD COLUMN     "idempotencyKey" VARCHAR(128),
ALTER COLUMN "source" SET DEFAULT 'GENERAL_ENQUIRY';

-- CreateIndex
CREATE UNIQUE INDEX "Enquiry_idempotencyKey_key" ON "Enquiry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Enquiry_siteId_followUpAt_idx" ON "Enquiry"("siteId", "followUpAt");

-- CreateIndex
CREATE INDEX "Enquiry_assignedToId_idx" ON "Enquiry"("assignedToId");

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

