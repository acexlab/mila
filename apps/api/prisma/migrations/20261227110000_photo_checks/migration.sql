-- Photo check: a selfie compared with the profile photos earns the verified badge.
CREATE TYPE "photo_check_state" AS ENUM ('started', 'in_review', 'approved', 'rejected', 'expired', 'withdrawn');

ALTER TABLE "profile_photos" ADD COLUMN "verified_at" TIMESTAMPTZ(6);

CREATE TABLE "photo_checks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "pose" VARCHAR(20) NOT NULL,
    "state" "photo_check_state" NOT NULL DEFAULT 'started',
    "upload_key" TEXT,
    "selfie_key" TEXT,
    "consent_version" TEXT NOT NULL,
    "reason" VARCHAR(20),
    "reviewed_by" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "photo_checks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "photo_checks_reason" CHECK (("state" = 'rejected') = ("reason" IS NOT NULL)),
    CONSTRAINT "photo_checks_submitted" CHECK ("state" <> 'in_review' OR ("submitted_at" IS NOT NULL AND "selfie_key" IS NOT NULL))
);
ALTER TABLE "photo_checks" ADD CONSTRAINT "photo_checks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "photo_checks_user_id_created_at_idx" ON "photo_checks"("user_id", "created_at" DESC);
CREATE INDEX "photo_checks_state_submitted_at_idx" ON "photo_checks"("state", "submitted_at");
CREATE UNIQUE INDEX "photo_checks_one_open" ON "photo_checks"("user_id") WHERE "state" IN ('started', 'in_review');
