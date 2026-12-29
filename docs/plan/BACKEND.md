# MILA — Backend architecture (Phase 1)

## 1. Stack (decided)

| Layer | Choice |
| --- | --- |
| Language | TypeScript (strict) everywhere |
| Repo | pnpm workspaces monorepo |
| API | NestJS 11, REST under `/v1`, OpenAPI generated |
| Realtime | Socket.IO gateway in the same NestJS app, Redis adapter |
| DB | PostgreSQL 16 + Prisma. Docker locally; Supabase (Mumbai, ap-south-1) in beta, used as plain Postgres only |
| Cache / queues | Redis 7; BullMQ for background jobs. Self-hosted on the Oracle VM (not Upstash: BullMQ polling and the matcher would exceed Upstash free command limits) |
| Validation | zod schemas in `packages/shared`, reused by app and API |
| Hosting (beta) | Oracle Cloud Always Free Ampere VM (ARM64, Mumbai or Hyderabad): API, worker, Redis, LiveKit, Caddy, all in Docker Compose. Growth path: Google Cloud Mumbai (Google for Startups credits) |
| Edge | Cloudflare (free): DNS, CDN, WAF, DDoS; API reached only through a Cloudflare Tunnel |
| Audio | LiveKit self-hosted on the Oracle VM with built-in TURN (`livekit-server --dev` locally) |
| Media | S3-compatible private bucket: MinIO locally, Cloudflare R2 in beta (no egress fees); sharp for resize + blur |
| Push | Firebase Cloud Messaging (Android + iOS via APNs key) |
| Login | Firebase Authentication phone OTP in staging/prod; our own OTP flow (`ConsoleOtpProvider`) for local dev and as a later cost-saving fallback (`Msg91OtpProvider`) |
| App integrity | Firebase App Check (Play Integrity / App Attest) |
| Age check | `AgeCheckProvider` interface: `MockAgeCheckProvider` (dev), real vendor chosen later |
| Image moderation | `ImageModerationProvider` interface: mock (dev), AWS Rekognition or Google Vision SafeSearch (prod) |
| Observability | pino logs, OpenTelemetry traces, Sentry errors |
| Admin | Vite + React app in `apps/admin`, served by the API at `/admin` (same origin, strict CSP). Separate staff accounts with password + TOTP |

## 2. Monorepo layout

```
Mila/
  .agent/rules/mila.md        rules for the coding agent
  docs/
    architecture/             PDF + decision record
    plan/                     DATABASE.md, BACKEND.md, TASKS.md
    design/prototype-v3.html  UI reference (open in a browser)
    reports/                  agent writes one report per task
  apps/
    prototype/                the Figma Make export, kept runnable, not shipped
    mobile/                   iOS + Android app
    api/                      NestJS
    admin/                    Next.js (later)
  packages/
    shared/                   zod schemas, DTO types, enums, constants
  infra/
    docker-compose.yml        postgres, redis, minio, livekit
  .github/workflows/ci.yml
```

## 3. API modules (`apps/api/src/modules`)

`auth`, `age-check`, `profiles`, `photos`, `preferences`, `config` (app_config + kill switches), `usage` (quotas), `discover`, `matches`, `chat`, `live` (queue, matcher, sessions, decisions), `livekit`, `realtime` (gateway), `notifications`, `safety` (blocks, reports, auto-rules), `moderation` (admin), `account` (pause, delete, purge), `audit`.
Shared: `prisma`, `redis`, `outbox`, `idempotency`, `guards` (`AuthGuard`, `CompletedProfileGuard`, `VerifiedAdultGuard`, `NotRestrictedGuard`, `RoleGuard`), `errors`.

## 4. Auth

1. **Staging/prod:** the app signs in with Firebase Auth phone OTP, then calls `POST /v1/auth/firebase {idToken, deviceId, platform}` with an App Check token. The API verifies the ID token with firebase-admin (`checkRevoked`, project id, `sign_in_provider = phone`, `phone_number` present), finds or creates the user by phone, and returns **our own** `{accessToken (JWT, 15 min), refreshToken (opaque, 30 days), isNewUser}`. Firebase is only the phone-number check; all sessions, roles and bans are ours.
2. **Local dev / fallback:** `POST /v1/auth/otp/start {phone}` and `/otp/verify` (rate limits 3/10 min per phone, 10/h per IP). Enabled only when `AUTH_PROVIDERS` contains `otp`; production refuses `ConsoleOtpProvider`.
3. `POST /v1/auth/refresh` rotates refresh token; reuse of an old token revokes the device's session family.
4. `POST /v1/auth/logout`.
Access to Discover, Live and chat requires: completed profile + passed age check + status active + at least 2 approved photos.

## 5. REST surface

```
GET    /v1/me                         own account + profile + limits left today
PATCH  /v1/me/profile
PUT    /v1/me/prompts
PUT    /v1/me/interests
PATCH  /v1/me/preferences
POST   /v1/me/photos/upload-url       → signed PUT url + photoId
POST   /v1/me/photos/{id}/complete    → queues processing
DELETE /v1/me/photos/{id}
PUT    /v1/me/photos/order
POST   /v1/me/age-check/start         → provider session
POST   /v1/me/consents
POST   /v1/me/pause | /v1/me/unpause
DELETE /v1/me                         starts deletion
POST   /v1/me/export                  build a copy of my data (GET = status + 5 min link, kept 24 h)
POST   /v1/me/consents/withdraw       {doc: terms|privacy} → starts deletion
POST   /v1/me/push-tokens

GET    /v1/discover/candidates?cursor=
POST   /v1/discover/swipes            {targetId, action}  (Idempotency-Key)
POST   /v1/discover/undo              last swipe only, within 30 s, not if it made a match, quota not refunded

POST   /v1/live/{mode}/join           mode = audio | chat → ticket
DELETE /v1/live/{mode}/join           leave queue
GET    /v1/live/sessions/{id}
POST   /v1/live/sessions/{id}/token   audio: LiveKit token
POST   /v1/live/sessions/{id}/leave
POST   /v1/live/sessions/{id}/skip    chat only
POST   /v1/live/sessions/{id}/like    chat: early "Like"
POST   /v1/live/sessions/{id}/decision {continue|pass}
POST   /v1/livekit/webhook            signature verified

GET    /v1/matches
GET    /v1/matches/{id}/messages?cursor=
POST   /v1/matches/{id}/messages      {clientMsgId, body}
POST   /v1/matches/{id}/read
POST   /v1/matches/{id}/unmatch

POST   /v1/blocks                     {userId}
DELETE /v1/blocks/{userId}
GET    /v1/blocks
POST   /v1/reports                    {userId, context, contextId, reason, details}
```

Errors: `{error:{code, message, retryable, correlationId}}` with codes `QUOTA_EXCEEDED, NOT_ELIGIBLE, ALREADY_IN_SESSION, SESSION_ENDED, MODE_DISABLED, BLOCKED, RATE_LIMITED, VALIDATION_FAILED, NOT_FOUND`. Never reveal whether someone blocked you.

## 6. Realtime events (Socket.IO, namespace `/rt`, JWT in handshake)

Envelope: `{eventId, type, version, at, data}`. Clients refetch over REST after important events.

`live.queued`, `live.matched`, `live.connecting`, `live.started {endsAt}`, `live.ending {secondsLeft}`, `live.ended {reason}`, `live.partner_liked` (chat), `live.decision_result {matched}`, `live.chat.message`, `live.chat.typing`, `match.created`, `chat.message`, `chat.read`, `chat.typing`, `account.restricted`.
Client → server: `live.heartbeat` (every 10 s while queued), `live.chat.send`, `chat.typing`.

## 7. Discover ranking (v1, rule-based)

Hard filters (both directions): active, completed, verified, not paused, ≥2 approved photos, gender ↔ show_genders, age within each other's range, city in each other's `city_ids` (empty = whole region), not swiped (pass < 30 days), not blocked either way, not already matched, not self.

Score (0–100), computed in SQL:
- intent match 25 (exact) / 10 (one side "figuring it out")
- shared interests 8 each, max 24
- recently active: 20 if < 24 h, 10 if < 7 days
- verified photo set complete (≥4 photos) 6
- new user boost 10 for first 7 days
- already liked you: +15 (hidden; never shown in the UI)
- small random jitter 0–5 so the feed doesn't feel static

Return 20 at a time with an opaque cursor; cache the ordered ID list in Redis for 1 h (`discover:{userId}`).

## 8. Live matching (audio + random chat)

**Join** checks: verified adult, status active, not paused, mode enabled (region + global kill switch), not in an active session, quota left (`audio_per_day` / `chat_per_day`), rate limit (max 20 joins/hour), not restricted from live. Then write a ticket:

```
HSET live:ticket:{userId} mode region gender showGenders age ageMin ageMax intents cityIds interests joinedAt
ZADD live:queue:{mode}:{regionId} {joinedAt} {userId}
EXPIRE ticket 30s (refreshed by heartbeat)
```

**Matcher worker** (one leader per mode+region using a Redis lock), every 500 ms:
1. Read up to 200 oldest tickets.
2. For each waiting user (oldest first), find the best partner among the others:
   - hard filters both ways (gender, age range, city set, not blocked, not paired in the last 24 h → `live:recent:{userId}` set, not reported by/about each other);
   - score = shared interests × 10 + intent match 20 + wait-time bonus (1 per second waited);
   - after 20 s waiting, relax city to whole region; never relax gender, age or blocks.
3. Claim both atomically with a Lua script (`ZREM` both only if both still present).
4. Create the session in Postgres (transaction 2 in DATABASE.md). If it fails, put the other ticket back.
5. Emit `live.matched` to both with the public projection only: first name, age, city, shared interests, **blurred** photo URL.
Queue wait over 60 s → emit `live.ended {reason: timeout}` and suggest trying later.

**Audio session**: create LiveKit room (random name, `maxParticipants=2`, `emptyTimeout=30`, no egress/recording) → issue tokens (TTL 2 min, can publish audio only) → state `connecting`. Webhook `participant_joined` for both → `active`, `ends_at = now + 60 s`, consume audio quota. If not both joined within 15 s → `failed/connect_failed`, no quota used. A BullMQ delayed job at `ends_at` deletes the room and sets `ended/completed`; the API also rejects actions after `ends_at`.

**Random chat session**: `active` immediately, `ends_at = now + 300 s`, consume chat quota at start. Messages go through the socket, are filtered, saved to `live_chat_messages`, then relayed. Skip ends the session (`skipped`) and the skipper may re-join; the partner is told "They moved on" without detail. Either side can tap Like during the chat; if both like, the match is created immediately.

**Decisions**: window of 120 s after end. Both `continue` → match (`source=audio|chat`) + `live.decision_result {matched:true}` to both, and the real photos become visible. Anything else → closed; no one learns the other's answer.

**Text filter** (random chat and first 20 match messages): block phone numbers, emails, URLs, UPI IDs, social handles; mask a profanity/abuse list (English + Malayalam transliterations); hard-block sexual solicitation keywords. Blocked messages are not delivered and the sender sees "This message can't be sent".

## 9. Photos

Upload with a signed PUT to `uploads/{userId}/{photoId}` → `complete` call queues a job: verify type and size (≤10 MB, jpeg/png/webp; the app converts HEIC to JPEG before upload because sharp prebuilt binaries cannot decode HEIC), strip EXIF (removes GPS), resize to 1080 px display + 320 px thumb, generate a heavy-blur variant (sharp `blur(40)` on a 64 px downscale), run image moderation. Safe → `approved`; unsure → manual queue; unsafe → `rejected`. Serving: short-lived signed GET URLs (5 min) issued only through DTOs that already passed the visibility check. Live modes only ever receive `blurred_key` URLs until a match exists.

## 10. Safety and moderation

- **Block**: immediate; removes from Discover, Live pairing, ends active session, hides match chat, unmatches.
- **Report**: always also blocks; captures evidence; `underage` reports get priority 0 and immediately restrict the reported user from Live until reviewed.
- **Auto rules** (BullMQ job after each report): 3 distinct reporters in 7 days → `restrict_live`; 5 → `restrict_all` pending review; ≥ 30% of a user's live sessions in 24 h end in reports → `restrict_live`; skip rate > 80 % over 20 sessions → throttle joins.
- **Kill switches**: `app_config` flags checked on every join and by the matcher; turning one off ends queued tickets and lets active sessions finish.
- **Admin console**: report queue sorted by priority, user view (no phone unless role admin), actions, appeals, config, audit log. MFA required.

## 11. Account

Pause hides from Discover and Live, keeps chats. Delete: status `deleted`, sessions revoked, profile hidden, matches ended, purge job after 30 days removes profile, photos, messages; reports and audit keep a pseudonymous id.

## 12. Non-functional targets for beta

- p95 REST latency < 300 ms in-region.
- Live pairing p50 < 10 s at 50+ users in queue.
- Audio connect success > 95 %.
- Zero duplicate matches or double quota use under concurrency tests.

## 13. Beta deployment (approved by ace 2026-12-01)

```
Phone ──HTTPS──> Cloudflare (WAF, DDoS, CDN) ──Tunnel──> Oracle VM: Caddy → api, worker
Phone ──WebRTC (UDP 50000-60000, TURN 3478/udp, TURN-TLS 443)──> Oracle VM: livekit
api/worker ──TLS──> Supabase Postgres (transaction pooler :6543)   api ──> Redis (same VM, private)
api ──S3 API──> Cloudflare R2 (private bucket, presigned URLs)     api ──> Firebase (Auth verify, App Check, FCM)
```

- **Oracle VM:** Ampere A1 (2 OCPU / 12 GB: Oracle halved the free allowance in 2026), Ubuntu, ARM64, so every image must be multi-arch. Account upgraded to Pay-As-You-Go (free resources stay free, avoids idle reclamation) with a budget alert. SSH by key only, from ace's IP or via Cloudflare Access; unattended security upgrades; host firewall opens only the LiveKit ports. The API has **no open inbound port**: it is reached only through `cloudflared`.
- **Supabase:** plain Postgres for Prisma. `DATABASE_URL` = transaction pooler (port 6543, `?pgbouncer=true&connection_limit=5`); `DIRECT_DATABASE_URL` = session pooler (IPv4) for migrations. **Turn off the Data API (PostgREST)** in project settings and enable RLS with no policies on every table, so nothing is reachable with Supabase anon keys. Free tier: 500 MB and no downloadable backups → nightly encrypted `pg_dump` to R2 plus a monthly restore drill.
- **Redis:** on the VM, password-protected, bound to the Docker network only, AOF on. It holds only rebuildable state.
- **LiveKit:** `livekit.<domain>` and `turn.<domain>` are DNS-only (grey cloud) in Cloudflare, since WebRTC can't go through the proxy. Built-in TURN with TLS on 443 for strict mobile networks. No recording or egress.
- **Single VM = single point of failure.** That's acceptable for a closed beta. Move to Google Cloud Mumbai (Cloud Run + Cloud SQL + Memorystore + LiveKit Cloud or a GKE node pool) when we outgrow it.
