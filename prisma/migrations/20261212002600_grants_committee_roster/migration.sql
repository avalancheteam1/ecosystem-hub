-- CreateEnum
CREATE TYPE "GrantCommitteeRole" AS ENUM ('CHAIR', 'MEMBER', 'ALTERNATE');

-- CreateTable
CREATE TABLE "grant_committee_seats" (
    "userId" TEXT NOT NULL,
    "role" "GrantCommitteeRole" NOT NULL,

    CONSTRAINT "grant_committee_seats_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "grant_committee_seats" ADD CONSTRAINT "grant_committee_seats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
