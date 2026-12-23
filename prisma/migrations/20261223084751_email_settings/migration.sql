-- CreateEnum
CREATE TYPE "EmailMode" AS ENUM ('active', 'confirm', 'off');

-- CreateTable
CREATE TABLE "email_settings" (
    "kind" TEXT NOT NULL,
    "mode" "EmailMode" NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_settings_pkey" PRIMARY KEY ("kind")
);
