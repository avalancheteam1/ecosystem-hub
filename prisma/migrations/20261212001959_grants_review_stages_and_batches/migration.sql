BEGIN;

-- AlterTable
ALTER TABLE "grant_applications" ADD COLUMN     "reviewBatchStart" TIMESTAMP(3),
ADD COLUMN     "shortlistedAt" TIMESTAMP(3);

-- Prisma stores these timestamps as UTC. With one submission event, the stored
-- submittedAt is exact, even if the transaction began in the previous quarter.
-- With later submissions or version updates, the first activity timestamp is
-- the available estimate for the original submission time.
WITH first_submissions AS (
    SELECT "targetId", "projectId", MIN("createdAt") AS submitted, COUNT(*) AS submissions
    FROM "project_activities"
    WHERE "program" = 'grants' AND "event" = 'submitted' AND "targetId" IS NOT NULL
    GROUP BY "targetId", "projectId"
)
UPDATE "grant_applications" AS application
SET "reviewBatchStart" = date_trunc('quarter', CASE
    WHEN first_submissions.submissions = 1 THEN application."submittedAt"
    ELSE first_submissions.submitted
END)
FROM first_submissions
WHERE application."id" = first_submissions."targetId"
  AND application."projectId" = first_submissions."projectId"
  AND application."status" <> 'DRAFT'
  AND application."submittedAt" IS NOT NULL;

-- A rolling deploy can leave the old application code serving after this
-- migration. Capture the first submission and clear terminal shortlist marks
-- in the same write in both versions.
CREATE FUNCTION set_grant_review_batch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."status" = 'SUBMITTED' AND NEW."submittedAt" IS NOT NULL
       AND (TG_OP = 'INSERT' OR OLD."submittedAt" IS NULL) THEN
        NEW."reviewBatchStart" := date_trunc('quarter', NEW."submittedAt");
    END IF;
    IF NEW."status" IN ('APPROVED', 'REJECTED', 'WITHDRAWN') THEN
        NEW."shortlistedAt" := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_grant_review_batch
BEFORE INSERT OR UPDATE OF "submittedAt", "status" ON "grant_applications"
FOR EACH ROW EXECUTE FUNCTION set_grant_review_batch();

-- CreateIndex
CREATE INDEX "grant_applications_reviewBatchStart_submittedAt_idx" ON "grant_applications"("reviewBatchStart" DESC, "submittedAt" DESC);

-- Legacy Audit readers query only audit_logs. Keep private shortlist history
-- in its own table so mixed deployments and binary rollbacks cannot expose it.
CREATE TABLE "grant_shortlist_audits" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "actorId" TEXT,
    "shortlisted" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "grant_shortlist_audits_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "grant_shortlist_audits_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "grant_shortlist_audits_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "grant_shortlist_audits_applicationId_idx" ON "grant_shortlist_audits"("applicationId");
CREATE INDEX "grant_shortlist_audits_actorId_idx" ON "grant_shortlist_audits"("actorId");
CREATE INDEX "grant_shortlist_audits_createdAt_idx" ON "grant_shortlist_audits"("createdAt");

COMMIT;
