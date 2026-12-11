-- AlterTable
ALTER TABLE "SeoMeta" ADD COLUMN     "noFollow" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ogDescription" TEXT,
ADD COLUMN     "ogImageUrl" VARCHAR(1000),
ADD COLUMN     "ogTitle" VARCHAR(255),
ADD COLUMN     "pageKey" VARCHAR(120),
ADD COLUMN     "siteName" VARCHAR(120),
ADD COLUMN     "twitterCard" VARCHAR(40),
ADD COLUMN     "twitterDescription" TEXT,
ADD COLUMN     "twitterTitle" VARCHAR(255);

-- CreateIndex
CREATE UNIQUE INDEX "SeoMeta_siteId_pageKey_key" ON "SeoMeta"("siteId", "pageKey");

