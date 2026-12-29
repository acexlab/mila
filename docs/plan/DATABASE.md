# MILA — Database design (Phase 1)

PostgreSQL 16 is the system of record. Redis holds only short-lived state (live queues, presence, rate limits, caches) and must be rebuildable from Postgres. ORM: Prisma. All timestamps are `timestamptz` in UTC. Daily limits use the calendar day in `Asia/Kolkata`.

IDs are UUID v7 (time-ordered) unless noted. Every table has `created_at`; mutable tables also have `updated_at`.

---

## 1. Product model this schema supports

| Mode | How people meet | Photos | Becomes a match when |
| --- | --- | --- | --- |
| Discover | Ranked photo feed, like / pass | Visible | Both liked each other |
| Audio match | "Join audio match" → server pairs 2 compatible users → 60 s LiveKit call | Blurred variant only | Both choose Continue after the call |
| Random chat | "Join random chat" → server pairs 2 compatible users → 5 min text session | Blurred variant only | Both tap Like / choose Continue |

All three produce a row in `matches` (with `source`), and all matches share one chat (`messages`).

---

## 2. Enums

```
user_status        : active | paused | restricted | banned | deleted
user_role          : user | moderator | admin
gender             : man | woman | non_binary
intent             : long_term | figuring_it_out | friendship_first
age_check_status   : pending | passed | failed | manual_review
photo_state        : pending | approved | rejected
swipe_action       : like | pass
live_mode          : audio | chat
live_state         : matched | connecting | active | ended | decided | failed
live_end_reason    : completed | left | skipped | reported | connect_failed | timeout | moderation | kill_switch
live_decision      : continue | pass
match_source       : swipe | audio | chat
match_status       : active | unmatched | blocked
message_status     : sent | delivered | read | removed
report_context     : profile | discover | audio | random_chat | match_chat
report_reason      : harassment | sexual_content | fake_or_scam | underage | hate | other
report_status      : open | in_review | actioned | dismissed
mod_action         : warn | restrict_live | restrict_all | ban | unban | remove_photo | clear
consent_doc        : terms | privacy | guidelines
platform           : ios | android | web
```

---

## 3. Tables

### Identity and access

**users**
| column | type | notes |
| --- | --- | --- |
| id | uuid pk | |
| phone_e164 | text unique not null | never returned to other users |
| phone_verified_at | timestamptz | |
| status | user_status default active | |
| role | user_role default user | |
| last_active_at | timestamptz | updated at most once / 5 min |
| deleted_at | timestamptz | soft delete; purge job after 30 days |

Index: `(status, last_active_at desc)`.

**otp_challenges** (local dev and the later MSG91 fallback only; production login uses Firebase Auth) — `id, phone_e164, code_hash (argon2/sha256+pepper), attempts int, expires_at, consumed_at, ip inet`. Index `(phone_e164, created_at desc)`. Max 5 attempts; 10 min expiry. Purge after 24 h.

**auth_sessions** — `id, user_id fk, refresh_token_hash unique, device_id, platform, user_agent, created_at, last_used_at, expires_at, revoked_at`. Refresh tokens rotate on every use; reuse of a revoked token revokes the whole device family.

**age_verifications** — `id, user_id fk, provider, provider_ref, status age_check_status, age_years int, verified_at, failure_reason`. No raw selfie video or ID images are stored by MILA; keep only the provider reference.

**consents** — `id, user_id, doc consent_doc, version text, accepted_at, ip`. Unique `(user_id, doc, version)`.

**push_tokens** — `id, user_id, family_id, platform, token unique, updated_at`. Pushes go only to tokens whose sign-in (`family_id`) is still live.

### Profile and preferences

**profiles** (1:1 with users)
| column | type | notes |
| --- | --- | --- |
| user_id | uuid pk fk | |
| first_name | varchar(20) not null | shown to others |
| birth_date | date not null | **restricted**: only age is ever exposed |
| gender | gender not null | |
| intent | intent not null | |
| city_id | int fk cities | shown as city name only |
| bio | varchar(300) | optional |
| completed_at | timestamptz | null until onboarding done |

Index: `(city_id, gender)`.

**cities** — `id serial, name, state, launch_region_id fk, active bool`. Seed: Kochi, Thiruvananthapuram, Kozhikode, Thrissur.

**launch_regions** — `id serial, name, timezone default 'Asia/Kolkata', admissions_open bool, live_audio_enabled bool, live_chat_enabled bool`.

**profile_photos** — `id, user_id fk, position smallint 0–5, original_key, display_key, thumb_key, blurred_key, width, height, state photo_state default pending, moderation_labels jsonb, reviewed_by, reviewed_at`. Unique `(user_id, position)`. Only `approved` photos are ever served. `blurred_key` is a server-generated heavy blur (never the original with CSS blur).

**prompt_catalog** — `id serial, text, active`. **profile_prompts** — `user_id, prompt_id, answer varchar(150), position smallint`; pk `(user_id, position)`.

**interests** — `id serial, slug unique, label`. **user_interests** — pk `(user_id, interest_id)`; 3–6 per user (enforced in service).

**preferences** (1:1)
| column | type | notes |
| --- | --- | --- |
| user_id | uuid pk | |
| show_genders | gender[] not null | |
| age_min / age_max | smallint | 18 ≤ min ≤ max ≤ 99 (check constraint) |
| intents | intent[] | empty = any |
| city_ids | int[] | empty = whole launch region |
| paused | bool default false | hides from Discover and Live |

### Limits and usage

**app_config** — `key text pk, value jsonb, updated_by, updated_at`. Seed: `swipes_per_day=20`, `audio_per_day=5`, `chat_per_day=10`, `audio_seconds=60`, `chat_seconds=300`, `decision_window_seconds=120`, kill switches `live_audio_enabled`, `live_chat_enabled`, `discover_enabled`.

**daily_usage** — `user_id, usage_date date, swipes_used int, audio_used int, chats_used int, version int`. Pk `(user_id, usage_date)`. Consumption is a single conditional `UPDATE ... WHERE used < limit RETURNING` after `INSERT ... ON CONFLICT DO NOTHING`, inside the command's transaction.

### Discover

**swipes** — `id, actor_id, target_id, action swipe_action, created_at, undone_at`. Unique `(actor_id, target_id)`; check `actor_id <> target_id`. Index `(target_id, action) where action='like'` for reciprocal lookup, `(actor_id, created_at desc)`.
Policy: a passed profile can reappear after 30 days (handled by deleting pass rows older than 30 days in a nightly job).

### Live modes (audio match and random chat)

**live_sessions**
| column | type | notes |
| --- | --- | --- |
| id | uuid pk | |
| mode | live_mode | |
| region_id | int | |
| user_lo / user_hi | uuid | canonical order, `user_lo < user_hi` check |
| state | live_state | server-driven only |
| provider_room | text | audio only; opaque random name |
| matched_at | timestamptz | |
| started_at | timestamptz | audio: when both connected; chat: when created |
| ends_at | timestamptz | authoritative end |
| ended_at | timestamptz | |
| end_reason | live_end_reason | |
| ended_by | uuid | who left / skipped / reported |
| version | int | increments on every transition (for event ordering) |

Indexes: `(user_lo, created_at desc)`, `(user_hi, created_at desc)`, `(state) where state in ('matched','connecting','active')`.

**live_participants** — `session_id, user_id, joined_at, left_at, is_active bool`. Pk `(session_id, user_id)`. **Partial unique index `(user_id) where is_active`** guarantees a user is never in two live sessions at once.

**live_decisions** — `session_id, user_id, decision live_decision, decided_at`. Pk `(session_id, user_id)`.

**live_chat_messages** — `id, session_id, sender_id, body varchar(500), filtered bool, created_at`. Retained 30 days after session end, longer only if attached to a report.

**recent_pairs** is kept in Redis (24 h TTL) and mirrored implicitly by `live_sessions`.

### Matches and chat

**matches** — `id, user_lo, user_hi, source match_source, source_ref uuid (swipe id or live_session id), status match_status, created_at, ended_at`. **Partial unique `(user_lo, user_hi) where status='active'`** — one active match per pair, so retries never duplicate.

**messages** — `id, match_id, sender_id, client_msg_id uuid, body varchar(2000), status message_status, created_at, delivered_at, read_at`. Unique `(sender_id, client_msg_id)` for idempotent sends. Index `(match_id, created_at desc)` for cursor pagination.

### Safety

**blocks** — pk `(blocker_id, blocked_id)`, check not equal. Read path always checks both directions.

**reports** — `id, reporter_id, reported_id, context report_context, context_id uuid, reason report_reason, details varchar(1000), status report_status, priority smallint (underage = 0 highest), assigned_to, resolved_at`. Index `(status, priority, created_at)`.

**report_evidence** — `report_id, kind (chat_excerpt|photo|profile_snapshot), ref, snapshot jsonb`. Captured at report time (e.g. last 50 random-chat lines). Access restricted to moderators; every view is audited.

**moderation_actions** — `id, target_user_id, report_id, moderator_id (null = automatic rule), action mod_action, reason, expires_at, created_at`.

**appeals** — `id, user_id, moderation_action_id, message, status, decided_by, decided_at`.

### Platform

**idempotency_keys** — pk `(user_id, key)`, `command, request_hash, response jsonb, status_code, created_at`. Purge after 48 h.

**outbox_events** — `id bigserial, type, aggregate_id, payload jsonb, created_at, published_at, attempts`. Written in the same transaction as the change; a worker publishes to sockets / push.

**audit_events** — append-only: `id, actor_id, action, target_type, target_id, meta jsonb, ip, created_at`. Admin and moderator actions always write here.

---

## 4. Critical transactions

1. **Swipe like** (`POST /v1/discover/swipes`, idempotency key required)
   `BEGIN` → consume swipe quota (conditional update) → insert swipe (unique) → if `action=like` and target already liked actor and no block either way → insert match `(source=swipe)` on conflict do nothing → outbox `match.created` → `COMMIT`.
2. **Live pairing** (matcher worker): Redis Lua script atomically removes both tickets from the queue → `BEGIN` → insert `live_sessions` + two `live_participants(is_active=true)` (partial unique index rejects a user already in a session) → outbox `live.matched` → `COMMIT`. On failure, re-enqueue the surviving ticket.
3. **Audio start**: LiveKit webhook `participant_joined` for the second user → `UPDATE live_sessions SET state='active', started_at=now(), ends_at=now()+60s WHERE id=? AND state='connecting'` → consume audio quota for both users in the same transaction.
4. **Live decision**: upsert `live_decisions` → if both rows exist and both `continue` → insert `matches(source=audio|chat)` on conflict do nothing → set session `decided`.
5. **Report**: insert report + evidence + block → if in a live session, end it (`end_reason=reported`) → outbox notifications → run auto-moderation rules.

---

## 5. Data that never leaves the server

Phone, birth date, exact location, original photo keys before approval, age-check provider data, reports about the user, other users' decisions. API responses use explicit DTOs; never serialize Prisma models directly.

## 6. Retention

| Data | Kept |
| --- | --- |
| OTP challenges | 24 h |
| Idempotency keys | 48 h |
| Random chat messages | 30 days after session (longer if reported) |
| Audio | never recorded |
| Deleted accounts | profile hidden immediately, purged after 30 days, with birth date, swipes and usage (reports and audit kept, pseudonymised) |
| Pass swipes | 30 days |
| Data exports | 24 h after they are ready |
