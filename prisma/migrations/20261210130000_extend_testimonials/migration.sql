-- CreateEnum
CREATE TYPE "TestimonialType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO');

-- AlterTable
ALTER TABLE "Testimonial" ADD COLUMN     "consentGiven" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "consentSource" VARCHAR(255),
ADD COLUMN     "customerLocation" VARCHAR(160),
ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "testimonialType" "TestimonialType" NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "videoSourceType" "ProjectVideoSourceType",
ADD COLUMN     "videoThumbnailMediaId" UUID,
ADD COLUMN     "videoUrl" VARCHAR(1000),
ADD COLUMN     "youtubeVideoId" VARCHAR(32);

-- AddForeignKey
ALTER TABLE "Testimonial" ADD CONSTRAINT "Testimonial_videoThumbnailMediaId_fkey" FOREIGN KEY ("videoThumbnailMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

