-- CreateEnum
CREATE TYPE "GrantDecisionState" AS ENUM ('HELD', 'RELEASED', 'DISCARDED');

-- AlterTable
ALTER TABLE "grant_decisions" ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "state" "GrantDecisionState" NOT NULL DEFAULT 'RELEASED';
