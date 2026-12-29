-- Premium and Super Premium: which plan someone has, the filters it opens, and calls per plan.
CREATE TYPE "paid_plan" AS ENUM ('premium', 'super_premium');

-- Super Premium runs until super_ends_at, then Premium until ends_at.
ALTER TABLE "memberships" ADD COLUMN "super_ends_at" TIMESTAMPTZ(6);
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_super_first" CHECK ("super_ends_at" <= "ends_at");

ALTER TABLE "membership_entries" ADD COLUMN "plan" "paid_plan";
UPDATE "membership_entries" SET "plan" = 'premium' WHERE "kind" <> 'cancelled';
ALTER TABLE "membership_entries" ADD CONSTRAINT "membership_entries_plan" CHECK (("kind" = 'cancelled') = ("plan" IS NULL));

ALTER TABLE "preferences"
    ADD COLUMN "interest_ids" INTEGER[] NOT NULL DEFAULT '{}',
    ADD COLUMN "verified_only" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "religions" TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN "same_answers" TEXT[] NOT NULL DEFAULT '{}';
-- The app used to save the person's own city here without asking. City and intent are now Premium filters that
-- someone chooses, so nobody should find one switched on that they never picked.
UPDATE "preferences" SET "city_ids" = '{}', "intents" = '{}';

-- One row is both the answer and the consent to it: deleting it withdraws both.
CREATE TABLE "religion_answers" (
    "user_id" UUID NOT NULL,
    "religion" VARCHAR(20) NOT NULL,
    "consent_version" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "religion_answers_pkey" PRIMARY KEY ("user_id")
);
ALTER TABLE "religion_answers" ADD CONSTRAINT "religion_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The free number of calls goes from 5 to 2, unless staff already chose another one.
UPDATE "app_config" SET "value" = '2' WHERE "key" = 'audio_per_day' AND "value" = '5';
