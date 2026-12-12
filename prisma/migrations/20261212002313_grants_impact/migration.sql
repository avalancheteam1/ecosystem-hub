-- CreateEnum
CREATE TYPE "GrantImpactValueKind" AS ENUM ('NUMBER', 'STATUS');

-- CreateEnum
CREATE TYPE "GrantImpactReviewOutcome" AS ENUM ('VERIFIED', 'CLARIFICATION');

-- CreateTable
CREATE TABLE "grant_impact_measures" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "kind" "GrantImpactValueKind" NOT NULL,
    "unit" TEXT NOT NULL,
    "statuses" TEXT[],
    "definition" TEXT NOT NULL,
    "window" TEXT NOT NULL,
    "baseline" TEXT NOT NULL,
    "baselineSource" TEXT NOT NULL,
    "target90" TEXT NOT NULL,
    "target180" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "changeReason" TEXT NOT NULL,
    "ownerId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grant_impact_measures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_impact_submissions" (
    "id" TEXT NOT NULL,
    "measureId" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "value" TEXT,
    "fromDate" TEXT NOT NULL,
    "throughDate" TEXT NOT NULL,
    "evidenceUrl" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grant_impact_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_impact_reviews" (
    "submissionId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "outcome" "GrantImpactReviewOutcome" NOT NULL,
    "message" TEXT NOT NULL,
    "nextAction" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grant_impact_reviews_pkey" PRIMARY KEY ("submissionId")
);

-- CreateIndex
CREATE INDEX "grant_impact_measures_ownerId_idx" ON "grant_impact_measures"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "grant_impact_measures_applicationId_revision_key" ON "grant_impact_measures"("applicationId", "revision");

-- CreateIndex
CREATE INDEX "grant_impact_submissions_measureId_day_createdAt_idx" ON "grant_impact_submissions"("measureId", "day", "createdAt");

-- CreateIndex
CREATE INDEX "grant_impact_reviews_reviewerId_idx" ON "grant_impact_reviews"("reviewerId");

-- AddForeignKey
ALTER TABLE "grant_impact_measures" ADD CONSTRAINT "grant_impact_measures_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_impact_measures" ADD CONSTRAINT "grant_impact_measures_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_impact_submissions" ADD CONSTRAINT "grant_impact_submissions_measureId_fkey" FOREIGN KEY ("measureId") REFERENCES "grant_impact_measures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_impact_reviews" ADD CONSTRAINT "grant_impact_reviews_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "grant_impact_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_impact_reviews" ADD CONSTRAINT "grant_impact_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
