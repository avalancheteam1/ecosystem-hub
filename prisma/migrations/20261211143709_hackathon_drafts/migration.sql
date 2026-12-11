-- CreateTable
CREATE TABLE "hackathon_shared_drafts" (
    "hackathonId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hackathon_shared_drafts_pkey" PRIMARY KEY ("hackathonId","projectId")
);

-- CreateIndex
CREATE INDEX "hackathon_shared_drafts_projectId_idx" ON "hackathon_shared_drafts"("projectId");

-- AddForeignKey
ALTER TABLE "hackathon_shared_drafts" ADD CONSTRAINT "hackathon_shared_drafts_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "hackathons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hackathon_shared_drafts" ADD CONSTRAINT "hackathon_shared_drafts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
