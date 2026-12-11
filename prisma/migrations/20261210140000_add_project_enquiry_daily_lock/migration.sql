-- CreateTable
CREATE TABLE "ProjectEnquiryDailyLock" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "normalizedPhone" VARCHAR(20) NOT NULL,
    "businessDate" VARCHAR(10) NOT NULL,
    "enquiryId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectEnquiryDailyLock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectEnquiryDailyLock_enquiryId_key" ON "ProjectEnquiryDailyLock"("enquiryId");

-- CreateIndex
CREATE INDEX "ProjectEnquiryDailyLock_siteId_businessDate_idx" ON "ProjectEnquiryDailyLock"("siteId", "businessDate");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectEnquiryDailyLock_siteId_projectId_normalizedPhone_bu_key" ON "ProjectEnquiryDailyLock"("siteId", "projectId", "normalizedPhone", "businessDate");

-- AddForeignKey
ALTER TABLE "ProjectEnquiryDailyLock" ADD CONSTRAINT "ProjectEnquiryDailyLock_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectEnquiryDailyLock" ADD CONSTRAINT "ProjectEnquiryDailyLock_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectEnquiryDailyLock" ADD CONSTRAINT "ProjectEnquiryDailyLock_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

