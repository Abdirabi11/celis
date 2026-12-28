-- Prompt 5: email magic links, identity linking, consent.

-- AlterTable: magic links share otp_requests (channel "email"); purpose/user_id
-- separate sign-in requests from requests to link a value to an existing account.
ALTER TABLE "otp_requests" ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'login',
ADD COLUMN     "user_id" UUID;

-- AlterTable: which legal documents the user accepted, and when.
ALTER TABLE "users" ADD COLUMN     "consent_accepted_at" TIMESTAMPTZ(3),
ADD COLUMN     "privacy_version" TEXT,
ADD COLUMN     "terms_version" TEXT;

-- CreateIndex
CREATE INDEX "otp_requests_user_id_idx" ON "otp_requests"("user_id");

-- AddForeignKey
ALTER TABLE "otp_requests" ADD CONSTRAINT "otp_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A link request always names the account it is for; a login never does.
ALTER TABLE "otp_requests" ADD CONSTRAINT "otp_requests_purpose_user_check"
  CHECK (("purpose" = 'login' AND "user_id" IS NULL) OR ("purpose" = 'link' AND "user_id" IS NOT NULL));

-- Consent is recorded completely or not at all.
ALTER TABLE "users" ADD CONSTRAINT "users_consent_complete_check"
  CHECK (num_nonnulls("terms_version", "privacy_version", "consent_accepted_at") IN (0, 3));
