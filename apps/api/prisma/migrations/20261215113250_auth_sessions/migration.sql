-- Prompt 4: refresh-token rotation with device families, OTP delivery tracking.

-- AlterTable
ALTER TABLE "otp_requests" ADD COLUMN     "delivery_status" TEXT,
ADD COLUMN     "locale" "Locale" NOT NULL DEFAULT 'so',
ADD COLUMN     "provider_message_id" TEXT;

-- AlterTable: family_id is backfilled (each existing row becomes its own family)
-- so the migration also applies to a non-empty table.
ALTER TABLE "sessions" ADD COLUMN     "family_id" UUID,
ADD COLUMN     "replaced_by_id" UUID,
ADD COLUMN     "revoked_reason" TEXT;
UPDATE "sessions" SET "family_id" = "id" WHERE "family_id" IS NULL;
ALTER TABLE "sessions" ALTER COLUMN "family_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "otp_requests_provider_provider_message_id_idx" ON "otp_requests"("provider", "provider_message_id");

-- CreateIndex
CREATE INDEX "sessions_family_id_idx" ON "sessions"("family_id");

-- OTP attempts never exceed the maximum (5); the service increments atomically.
ALTER TABLE "otp_requests" ADD CONSTRAINT "otp_requests_attempts_range_check" CHECK ("attempts" >= 0 AND "attempts" <= 5);
