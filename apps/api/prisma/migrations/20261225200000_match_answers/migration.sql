-- Personal sign-up answers used for matching.
CREATE TABLE "match_answers" (
    "user_id" UUID NOT NULL,
    "question_id" VARCHAR(40) NOT NULL,
    "option_ids" TEXT[] NOT NULL,
    "priority" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "match_answers_pkey" PRIMARY KEY ("user_id", "question_id"),
    CONSTRAINT "match_answers_options" CHECK (cardinality("option_ids") BETWEEN 1 AND 3)
);
ALTER TABLE "match_answers" ADD CONSTRAINT "match_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Private answers hang off the consent, so the database itself refuses them without one and drops them with it.
CREATE TABLE "private_answer_consents" (
    "user_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "private_answer_consents_pkey" PRIMARY KEY ("user_id")
);
ALTER TABLE "private_answer_consents" ADD CONSTRAINT "private_answer_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "private_match_answers" (
    "user_id" UUID NOT NULL,
    "question_id" VARCHAR(40) NOT NULL,
    "option_ids" TEXT[] NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "private_match_answers_pkey" PRIMARY KEY ("user_id", "question_id"),
    CONSTRAINT "private_match_answers_options" CHECK (cardinality("option_ids") BETWEEN 1 AND 3)
);
ALTER TABLE "private_match_answers" ADD CONSTRAINT "private_match_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "private_answer_consents"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
