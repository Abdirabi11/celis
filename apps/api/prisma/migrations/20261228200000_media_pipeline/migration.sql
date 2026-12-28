-- Prompt 7: media pipeline.

-- Moderation cases can be about one image.
ALTER TYPE "TargetType" ADD VALUE 'media';

ALTER TABLE "media" ADD COLUMN "sha256" CHAR(64),
ADD COLUMN "rejection_reason" TEXT,
ADD COLUMN "original_purged_at" TIMESTAMPTZ(3),
ADD COLUMN "purged_at" TIMESTAMPTZ(3);

ALTER TABLE "media" ADD CONSTRAINT "media_rejection_reason_check"
  CHECK ("rejection_reason" IS NULL OR "status" = 'rejected');
ALTER TABLE "media" ADD CONSTRAINT "media_purged_after_deleted_check"
  CHECK ("purged_at" IS NULL OR "deleted_at" IS NOT NULL);

-- One live upload per user, kind and file: the same photo is reused, not stored twice.
-- Prisma cannot express partial indexes, so this one lives only here.
CREATE UNIQUE INDEX "media_live_upload_key" ON "media" ("owner_id", "kind", "sha256")
  WHERE "deleted_at" IS NULL AND "status" <> 'rejected';

-- The hourly cleanup looks for deleted rows whose files are still there.
CREATE INDEX "media_to_purge_idx" ON "media" ("id")
  WHERE "deleted_at" IS NOT NULL AND "purged_at" IS NULL;
