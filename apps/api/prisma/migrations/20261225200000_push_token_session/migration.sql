-- Ties a push token to the sign-in that registered it. No released app has registered one yet, and the app
-- registers again at every start, so old rows can go.
DELETE FROM "push_tokens";
ALTER TABLE "push_tokens" ADD COLUMN "family_id" UUID NOT NULL;
