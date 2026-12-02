ALTER TABLE "earn_awards"
  ADD COLUMN "payoutWalletRequestedAt" TIMESTAMP(3),
  ADD COLUMN "payoutWalletAddress" TEXT,
  ADD COLUMN "payoutWalletVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "payoutWalletNonce" UUID,
  ADD COLUMN "payoutWalletChallengeAddress" TEXT,
  ADD COLUMN "payoutWalletChallengeAt" TIMESTAMP(3);
