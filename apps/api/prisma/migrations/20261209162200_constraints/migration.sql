-- Rules Prisma cannot express. Guarded by test/db-constraints.e2e-spec.ts
-- (Prisma drops unknown indexes on `migrate dev` diffs; the test fails if one disappears).

-- users / identity
ALTER TABLE otp_challenges ADD CONSTRAINT otp_attempts_range CHECK (attempts BETWEEN 0 AND 5);
ALTER TABLE age_verifications ADD CONSTRAINT age_years_range CHECK (age_years IS NULL OR age_years BETWEEN 0 AND 130);
-- One final (passed/failed) age decision per user; no retry after a failed check.
CREATE UNIQUE INDEX age_verifications_one_final ON age_verifications (user_id) WHERE status IN ('passed', 'failed');

-- profile
ALTER TABLE profiles ADD CONSTRAINT profiles_first_name_len CHECK (first_name IS NULL OR char_length(first_name) BETWEEN 1 AND 20);
ALTER TABLE profile_photos ADD CONSTRAINT photo_position_range CHECK (position BETWEEN 0 AND 5);
ALTER TABLE profile_photos ADD CONSTRAINT profile_photos_user_position_key UNIQUE (user_id, position) DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE profile_prompts ADD CONSTRAINT prompt_position_range CHECK (position BETWEEN 0 AND 2);
ALTER TABLE preferences ADD CONSTRAINT preferences_age_range CHECK (age_min >= 18 AND age_min <= age_max AND age_max <= 99);
ALTER TABLE preferences ADD CONSTRAINT preferences_show_genders_nonempty CHECK (cardinality(show_genders) >= 1);

-- usage
ALTER TABLE daily_usage ADD CONSTRAINT daily_usage_nonneg CHECK (swipes_used >= 0 AND audio_used >= 0 AND chats_used >= 0);

-- discover
ALTER TABLE swipes ADD CONSTRAINT swipes_no_self CHECK (actor_id <> target_id);
CREATE INDEX swipes_reciprocal_like ON swipes (target_id, actor_id) WHERE action = 'like';

-- live
ALTER TABLE live_sessions ADD CONSTRAINT live_sessions_canonical CHECK (user_lo < user_hi);
CREATE INDEX live_sessions_open_state ON live_sessions (state) WHERE state IN ('matched', 'connecting', 'active');
CREATE UNIQUE INDEX live_participants_one_active ON live_participants (user_id) WHERE is_active;

-- matches
ALTER TABLE matches ADD CONSTRAINT matches_canonical CHECK (user_lo < user_hi);
CREATE UNIQUE INDEX matches_one_active_pair ON matches (user_lo, user_hi) WHERE status = 'active';
ALTER TABLE matches ADD CONSTRAINT matches_user_lo_fkey FOREIGN KEY (user_lo) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE matches ADD CONSTRAINT matches_user_hi_fkey FOREIGN KEY (user_hi) REFERENCES users(id) ON DELETE RESTRICT;

-- safety
ALTER TABLE blocks ADD CONSTRAINT blocks_no_self CHECK (blocker_id <> blocked_id);
ALTER TABLE reports ADD CONSTRAINT reports_no_self CHECK (reporter_id <> reported_id);
ALTER TABLE report_evidence ADD CONSTRAINT report_evidence_kind CHECK (kind IN ('chat_excerpt', 'photo', 'profile_snapshot'));
ALTER TABLE appeals ADD CONSTRAINT appeals_status CHECK (status IN ('open', 'upheld', 'overturned'));
ALTER TABLE grievances ADD CONSTRAINT grievances_status CHECK (status IN ('open', 'in_progress', 'resolved'));

-- one current version per legal document
CREATE UNIQUE INDEX legal_documents_one_current ON legal_documents (doc) WHERE current;

-- outbox
CREATE INDEX outbox_unpublished ON outbox_events (id) WHERE published_at IS NULL;

-- audit_events is append-only.
CREATE OR REPLACE FUNCTION audit_events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_events_no_update BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();
