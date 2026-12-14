BEGIN;

-- AlterTable
ALTER TABLE "grant_applications" ADD COLUMN     "reviewBatchId" TEXT,
ADD COLUMN     "shortlistSubmissionAt" TIMESTAMP(3),
ADD COLUMN     "shortlistedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "grant_review_batches" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grant_review_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_shortlist_audits" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "actorId" TEXT,
    "shortlisted" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grant_shortlist_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grant_review_batches_startsAt_key" ON "grant_review_batches"("startsAt");

-- CreateIndex
CREATE INDEX "grant_shortlist_audits_applicationId_idx" ON "grant_shortlist_audits"("applicationId");

-- CreateIndex
CREATE INDEX "grant_shortlist_audits_actorId_idx" ON "grant_shortlist_audits"("actorId");

-- CreateIndex
CREATE INDEX "grant_shortlist_audits_createdAt_idx" ON "grant_shortlist_audits"("createdAt");

-- CreateIndex
CREATE INDEX "grant_applications_reviewBatchId_submittedAt_idx" ON "grant_applications"("reviewBatchId", "submittedAt" DESC);

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_reviewBatchId_fkey" FOREIGN KEY ("reviewBatchId") REFERENCES "grant_review_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_shortlist_audits" ADD CONSTRAINT "grant_shortlist_audits_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_shortlist_audits" ADD CONSTRAINT "grant_shortlist_audits_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed historical windows from successful submissions, preserving Unassigned
-- for cases without matching activity. On repeat submissions the earliest
-- activity is the estimate for the original UTC quarter.
CREATE TEMP TABLE grants_historical_batches ON COMMIT DROP AS
WITH first_submissions AS (
    SELECT "targetId", "projectId", MIN("createdAt") AS submitted, COUNT(*) AS submissions
    FROM "project_activities"
    WHERE "program" = 'grants' AND "event" = 'submitted' AND "targetId" IS NOT NULL
    GROUP BY "targetId", "projectId"
)
SELECT application."id", date_trunc('quarter', CASE
    WHEN history.submissions = 1 THEN application."submittedAt"
    ELSE history.submitted
END) AS starts_at
FROM "grant_applications" AS application
JOIN first_submissions AS history
  ON application."id" = history."targetId"
  AND application."projectId" = history."projectId"
WHERE application."status" <> 'DRAFT' AND application."submittedAt" IS NOT NULL;

INSERT INTO "grant_review_batches" ("id", "name", "startsAt", "endsAt", "updatedAt")
SELECT DISTINCT 'c' || substr(md5('grant-review-batch:' || to_char(starts_at, 'YYYY-MM-DD')), 1, 24),
    to_char(starts_at, '"Q"Q YYYY'),
    starts_at, starts_at + interval '3 months', CURRENT_TIMESTAMP
FROM grants_historical_batches;

UPDATE "grant_applications" AS application
SET "reviewBatchId" = batch."id"
FROM grants_historical_batches AS history
JOIN "grant_review_batches" AS batch ON batch."startsAt" = history.starts_at
WHERE application."id" = history."id";

COMMIT;
