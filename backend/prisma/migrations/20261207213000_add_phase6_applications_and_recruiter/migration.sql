-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CANDIDATE', 'RECRUITER');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'CANDIDATE';

-- AlterTable
ALTER TABLE "JobListing" ADD COLUMN     "postedById" INTEGER;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "coverNote" TEXT,
ADD COLUMN     "resumeUrl" TEXT;

-- CreateIndex
CREATE INDEX "JobListing_source_idx" ON "JobListing"("source");

-- CreateIndex
CREATE UNIQUE INDEX "Application_userId_jobListingId_key" ON "Application"("userId", "jobListingId");

-- AddForeignKey
ALTER TABLE "JobListing" ADD CONSTRAINT "JobListing_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
