-- AlterTable
ALTER TABLE "project_members" ADD COLUMN     "organizationReader" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "project_organizations" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "invitesPaused" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "project_organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_organization_members" (
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_organization_members_pkey" PRIMARY KEY ("organizationId","userId")
);

-- CreateTable
CREATE TABLE "project_organization_invites" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_organization_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_organizations_projectId_key" ON "project_organizations"("projectId");

-- CreateIndex
CREATE INDEX "project_organization_members_userId_idx" ON "project_organization_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "project_organization_invites_tokenHash_key" ON "project_organization_invites"("tokenHash");

-- CreateIndex
CREATE INDEX "project_organization_invites_organizationId_idx" ON "project_organization_invites"("organizationId");

-- AddForeignKey
ALTER TABLE "project_organizations" ADD CONSTRAINT "project_organizations_id_fkey" FOREIGN KEY ("id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_organizations" ADD CONSTRAINT "project_organizations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_organization_members" ADD CONSTRAINT "project_organization_members_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "project_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_organization_members" ADD CONSTRAINT "project_organization_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_organization_invites" ADD CONSTRAINT "project_organization_invites_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "project_organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_organization_invites" ADD CONSTRAINT "project_organization_invites_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
