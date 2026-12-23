-- CreateTable
CREATE TABLE "grant_ai_review_settings" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "usageDay" DATE,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "grant_ai_review_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_ai_reviews" (
    "applicationId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessment" JSONB,
    "sourceFindings" JSONB,
    "rubricVersion" TEXT,
    "model" TEXT,

    CONSTRAINT "grant_ai_reviews_pkey" PRIMARY KEY ("applicationId","submittedAt")
);

-- CreateTable
CREATE TABLE "inference_worker_checks" (
    "id" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "zdrFingerprint" TEXT,

    CONSTRAINT "inference_worker_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "grant_ai_reviews_status_nextAttemptAt_idx" ON "grant_ai_reviews"("status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "grant_ai_reviews" ADD CONSTRAINT "grant_ai_reviews_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
