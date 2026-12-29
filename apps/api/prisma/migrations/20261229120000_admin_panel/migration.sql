-- Admin panel: super admins, premium memberships and their payment records.
ALTER TYPE "user_role" ADD VALUE 'super_admin';

CREATE TABLE "memberships" (
    "user_id" UUID NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "memberships_pkey" PRIMARY KEY ("user_id")
);
CREATE INDEX "memberships_ends_at_idx" ON "memberships"("ends_at");
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "membership_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "days" SMALLINT,
    "amount_paise" INTEGER,
    "reference" VARCHAR(80),
    "note" VARCHAR(500) NOT NULL,
    "added_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "membership_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "membership_entries_shape" CHECK (
        ("kind" = 'paid' AND "days" > 0 AND "amount_paise" > 0 AND "reference" IS NOT NULL AND "days" IS NOT NULL AND "amount_paise" IS NOT NULL)
        OR ("kind" = 'free' AND "days" > 0 AND "days" IS NOT NULL AND "amount_paise" IS NULL AND "reference" IS NULL)
        OR ("kind" = 'cancelled' AND "days" IS NULL AND "amount_paise" IS NULL AND "reference" IS NULL)
    )
);
CREATE INDEX "membership_entries_user_id_created_at_idx" ON "membership_entries"("user_id", "created_at" DESC);
CREATE UNIQUE INDEX "membership_entries_reference_once" ON "membership_entries"(lower("reference"));
ALTER TABLE "membership_entries" ADD CONSTRAINT "membership_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "memberships"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
