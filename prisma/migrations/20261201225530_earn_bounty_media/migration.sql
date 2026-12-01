-- Optional visuals for existing and new Earn listings.
ALTER TABLE "earn_bounties" ADD COLUMN "coverUrl" TEXT;
ALTER TABLE "organizations" ADD COLUMN "logoUrl" TEXT;
