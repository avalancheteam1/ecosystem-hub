-- CreateEnum
CREATE TYPE "GrantStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "GrantOutcome" AS ENUM ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED');

-- CreateEnum
CREATE TYPE "GrantMilestoneStatus" AS ENUM ('PENDING', 'SUBMITTED', 'VERIFIED', 'RETURNED');

-- CreateEnum
CREATE TYPE "GrantDeliveryStatus" AS ENUM ('SUBMITTED', 'VERIFIED', 'RETURNED');

-- CreateTable
CREATE TABLE "grant_applications" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "projectVersionId" TEXT,
    "status" "GrantStatus" NOT NULL DEFAULT 'DRAFT',
    "answers" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grant_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_milestones" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "GrantMilestoneStatus" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "grant_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_deliveries" (
    "id" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "status" "GrantDeliveryStatus" NOT NULL DEFAULT 'SUBMITTED',
    "note" TEXT,
    "internalNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewerId" TEXT,

    CONSTRAINT "grant_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grant_decisions" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "outcome" "GrantOutcome" NOT NULL,
    "note" TEXT NOT NULL,
    "internalNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewerId" TEXT,

    CONSTRAINT "grant_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "grant_applications_applicantId_updatedAt_idx" ON "grant_applications"("applicantId", "updatedAt");

-- CreateIndex
CREATE INDEX "grant_applications_status_submittedAt_idx" ON "grant_applications"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "grant_applications_submittedAt_idx" ON "grant_applications"("submittedAt");

-- CreateIndex
CREATE INDEX "grant_applications_projectId_idx" ON "grant_applications"("projectId");

-- CreateIndex
CREATE INDEX "grant_applications_projectVersionId_idx" ON "grant_applications"("projectVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "grant_milestones_applicationId_position_key" ON "grant_milestones"("applicationId", "position");

-- CreateIndex
CREATE INDEX "grant_deliveries_milestoneId_createdAt_idx" ON "grant_deliveries"("milestoneId", "createdAt");

-- CreateIndex
CREATE INDEX "grant_deliveries_reviewerId_idx" ON "grant_deliveries"("reviewerId");

-- CreateIndex
CREATE INDEX "grant_decisions_applicationId_createdAt_idx" ON "grant_decisions"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "grant_decisions_reviewerId_idx" ON "grant_decisions"("reviewerId");

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_applications" ADD CONSTRAINT "grant_applications_projectVersionId_fkey" FOREIGN KEY ("projectVersionId") REFERENCES "project_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_milestones" ADD CONSTRAINT "grant_milestones_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_deliveries" ADD CONSTRAINT "grant_deliveries_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "grant_milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_deliveries" ADD CONSTRAINT "grant_deliveries_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_decisions" ADD CONSTRAINT "grant_decisions_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "grant_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grant_decisions" ADD CONSTRAINT "grant_decisions_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
