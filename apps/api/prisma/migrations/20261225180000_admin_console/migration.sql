-- S04: staff accounts for the admin console, one appeal per decision, answers to complaints.
CREATE TABLE "staff_accounts" (
    "id" UUID NOT NULL,
    "username" VARCHAR(40) NOT NULL,
    "role" "user_role" NOT NULL,
    "password_hash" TEXT NOT NULL,
    "totp_enc" TEXT,
    "totp_confirmed_at" TIMESTAMPTZ(6),
    "last_totp_step" BIGINT NOT NULL DEFAULT 0,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "disabled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_accounts_username_key" ON "staff_accounts"("username");
ALTER TABLE "staff_accounts" ADD CONSTRAINT "staff_accounts_role" CHECK ("role" <> 'user');

CREATE TABLE "staff_sessions" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_sessions_token_hash_key" ON "staff_sessions"("token_hash");
CREATE INDEX "staff_sessions_staff_id_idx" ON "staff_sessions"("staff_id");
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "appeals_moderation_action_id_key" ON "appeals"("moderation_action_id");

ALTER TABLE "grievances" ADD COLUMN "response" VARCHAR(2000), ADD COLUMN "handled_by" UUID;
