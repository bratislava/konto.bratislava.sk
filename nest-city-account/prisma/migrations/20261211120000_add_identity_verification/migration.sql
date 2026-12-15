-- CreateEnum
CREATE TYPE "IdentityVerificationMethodEnum" AS ENUM ('IDENTITY_CARD', 'EID', 'MANUAL');

-- CreateTable
CREATE TABLE "IdentityVerification" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID,
    "legalPersonId" UUID,
    "method" "IdentityVerificationMethodEnum" NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "IdentityVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdentityVerification_userId_idx" ON "IdentityVerification"("userId");

-- CreateIndex
CREATE INDEX "IdentityVerification_legalPersonId_idx" ON "IdentityVerification"("legalPersonId");

-- AddForeignKey
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "IdentityVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "IdentityVerification_legalPersonId_fkey" FOREIGN KEY ("legalPersonId") REFERENCES "LegalPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IdentityVerification"
    ADD CONSTRAINT check_identity_verification_single_owner
        CHECK (num_nonnulls("userId", "legalPersonId") = 1);

-- Backfill from the tier cache. On 2026-12-14 every account with a birth number had it set in
-- prod, so no verified account is skipped.
-- TODO(#1802) Before the deploy to prod, compare "cognitoTier" with Cognito `custom:tier`, which
-- authorized until now. The old code wrote Cognito first and the column only when it could, so the
-- column can say NEW (or QUEUE_IDENTITY_CARD, NOT_VERIFIED_IDENTITY_CARD) for a user verified in
-- Cognito. Such a user gets no row here and becomes NEW. Fix the column of every mismatch first.
INSERT INTO "IdentityVerification" ("id", "userId", "method", "verifiedAt")
SELECT gen_random_uuid(),
       u."id",
       u."cognitoTier"::text::"IdentityVerificationMethodEnum",
       COALESCE(u."lastVerificationIdentityCard", u."updatedAt")
FROM "User" u
WHERE u."cognitoTier" IN ('IDENTITY_CARD', 'EID')
  AND u."birthNumber" IS NOT NULL;

INSERT INTO "IdentityVerification" ("id", "legalPersonId", "method", "verifiedAt")
SELECT gen_random_uuid(),
       lp."id",
       lp."cognitoTier"::text::"IdentityVerificationMethodEnum",
       COALESCE(lp."lastVerificationAttempt", lp."updatedAt")
FROM "LegalPerson" lp
WHERE lp."cognitoTier" IN ('IDENTITY_CARD', 'EID')
  AND lp."ico" IS NOT NULL
  AND lp."birthNumber" IS NOT NULL;
