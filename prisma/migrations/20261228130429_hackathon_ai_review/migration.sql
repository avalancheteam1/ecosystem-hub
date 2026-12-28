-- AlterTable
ALTER TABLE "hackathon_stages" ADD COLUMN     "aiAssessmentsUsed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "aiScreensUsed" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "hackathon_ai_reviews" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "deep" BOOLEAN NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hackathon_ai_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hackathon_ai_reviews_entryId_fingerprint_deep_key" ON "hackathon_ai_reviews"("entryId", "fingerprint", "deep");

-- AddForeignKey
ALTER TABLE "hackathon_ai_reviews" ADD CONSTRAINT "hackathon_ai_reviews_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "hackathon_stage_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
