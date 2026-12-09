-- CreateEnum
CREATE TYPE "ProjectVideoSourceType" AS ENUM ('YOUTUBE', 'DIRECT_URL', 'UPLOADED');

-- CreateTable
CREATE TABLE "ProjectVideo" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "mediaId" UUID,
    "sourceType" "ProjectVideoSourceType" NOT NULL,
    "title" VARCHAR(200),
    "videoUrl" VARCHAR(1000) NOT NULL,
    "youtubeVideoId" VARCHAR(32),
    "autoplay" BOOLEAN NOT NULL DEFAULT true,
    "muted" BOOLEAN NOT NULL DEFAULT true,
    "loop" BOOLEAN NOT NULL DEFAULT true,
    "startSeconds" INTEGER NOT NULL DEFAULT 0,
    "durationSeconds" INTEGER DEFAULT 10,
    "showControls" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectVideo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectDocument" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "mediaId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "downloadLabel" VARCHAR(120) NOT NULL,
    "documentUrl" VARCHAR(1000) NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectVideo_projectId_sortOrder_idx" ON "ProjectVideo"("projectId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProjectVideo_mediaId_idx" ON "ProjectVideo"("mediaId");

-- CreateIndex
CREATE INDEX "ProjectDocument_projectId_sortOrder_idx" ON "ProjectDocument"("projectId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProjectDocument_mediaId_idx" ON "ProjectDocument"("mediaId");

-- AddForeignKey
ALTER TABLE "ProjectVideo" ADD CONSTRAINT "ProjectVideo_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectVideo" ADD CONSTRAINT "ProjectVideo_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
