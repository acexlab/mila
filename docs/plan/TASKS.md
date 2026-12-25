# MILA — Build task list for Antigravity

Work top to bottom. Do **one task at a time**. For each task:

1. Read `.agent/rules/mila.md`, then the files listed under **Read**.
2. Create branch `task/<ID>-<short-name>`.
3. Build it. Write tests for every acceptance check.
4. Run the checks. Write `docs/reports/<ID>.md` (what you built, commands + output, anything skipped, open questions).
5. Tick the box here (`[x]`), commit, and **stop**. Claude reviews before the next task starts.

Reference documents: `docs/plan/DATABASE.md`, `docs/plan/BACKEND.md`, `docs/design/prototype-v3.html` (open in a browser; this is the target UI), `docs/architecture/MILA_Phase_1_Technical_Architecture_and_Project_Plan.pdf`.

Mobile framework: **React Native with Expo (TypeScript)** — confirmed by ace on 2026-11-30.

---

## Phase 0 — Foundation

- [x] **F01 Monorepo restructure**
  Read: BACKEND.md §2.
  Move the current Figma Make app (src/, index.html, vite.config.ts, package.json, public/, .figma/, tsconfig.json) into `apps/prototype/` unchanged and keep it runnable. Create pnpm workspace root (`pnpm-workspace.yaml`, root `package.json` with scripts `dev:api`, `dev:mobile`, `test`, `lint`, `typecheck`). Create `packages/shared` (TypeScript, zod, exports enums from DATABASE.md §2). Replace root `AGENTS.md` and `CLAUDE.md` with one line each pointing to `.agent/rules/mila.md`. `git init` if needed; first commit on `main`.
  Done when: `pnpm install` works at root; `pnpm --filter prototype dev` serves the old prototype; `pnpm -r typecheck` passes.

- [x] **F02 Local infrastructure**
  `infra/docker-compose.yml`: postgres:16, redis:7, minio (+ bucket bootstrap), livekit-server in dev mode. `infra/.env.example` with placeholders only; real `.env` is git-ignored.
  Done when: `docker compose up -d` starts all four and healthchecks pass.

- [x] **F03 API skeleton**
  `apps/api`: NestJS 11, strict TS, `@nestjs/config` with zod-validated env (fail fast), pino logger with request id, global error filter producing the error shape in BACKEND.md §5, OpenAPI at `/docs` (dev only), `GET /v1/health` checking Postgres + Redis, Helmet, CORS allowlist, global rate limiter (Redis-backed).
  Done when: health returns ok with both deps up and 503 when one is down; one e2e test per behaviour.

- [x] **F04 Database schema part 1**
  Prisma schema for: users, otp_challenges, auth_sessions, age_verifications, consents, push_tokens, profiles, cities, launch_regions, profile_photos, prompt_catalog, profile_prompts, interests, user_interests, preferences, app_config, audit_events. Raw SQL migration for check constraints and partial indexes Prisma can't express. Seed: 4 cities, 1 region, 20 prompts, 30 interests, app_config defaults.
  Done when: `prisma migrate reset` + seed works; constraint tests pass (age range check, unique photo position).

- [x] **F05 Database schema part 2**
  swipes, daily_usage, matches, messages, blocks, reports, report_evidence, moderation_actions, appeals, live_sessions, live_participants, live_decisions, live_chat_messages, idempotency_keys, outbox_events.
  Done when: tests prove: no self-swipe, one swipe per pair, one active match per pair, one active live session per user (partial unique index), one decision per user per session, unique client_msg_id per sender.

- [x] **F06 Shared infrastructure in API**
  Prisma module, Redis module, idempotency interceptor (header `Idempotency-Key`, stores response, replays on retry, 409 on different body), outbox writer + BullMQ publisher worker, audit service, guards listed in BACKEND.md §3.
  Done when: tests show a retried POST returns the identical response and does not run twice.

- [x] **F07 CI**
  `.github/workflows/ci.yml`: install, lint, typecheck, unit tests, API e2e tests against service containers (postgres, redis).
  Done when: workflow passes on a PR.

## Phase 1 — Identity and profile

- [x] **A01 OTP auth + sessions**  (BACKEND.md §4)
  OtpProvider interface + ConsoleOtpProvider. Hash codes, 5 attempts, 10 min expiry, rate limits. JWT access + rotating refresh, reuse detection, logout. Never log codes or tokens.
  Done when: tests cover happy path, wrong code, expiry, rate limit, refresh rotation, refresh reuse revokes family.

- [x] **A01b Firebase phone login**  (approved stack change, 2026-12-01)
  `POST /v1/auth/firebase {idToken, deviceId, platform}` → verify with firebase-admin → find/create user by phone → issue our own session (reuse the A01 session code). `AUTH_PROVIDERS` env (`otp`, `firebase`); OTP endpoints 404 when `otp` is off. `FirebaseTokenVerifier` interface with a fake for tests. `prisma` gets `directUrl` for Supabase.
  Done when: tests for new/existing user, expired/revoked token, token without phone, non-phone provider, wrong project, banned user.

- [x] **P01 Phone number encryption**  (do right after A01b)
  Replace `users.phone_e164` and `otp_challenges.phone_e164` with `phone_hash` (HMAC-SHA256 with `PHONE_HASH_KEY`, unique, used for lookup) and `phone_enc` (AES-256-GCM, key `PHONE_ENC_KEY` from env locally, KMS later; store key version). Only the owner endpoint and admin role decrypt. Migrate A01 code.
  Done when: no plaintext phone anywhere in the DB (test scans all text columns); login still works; tests for wrong-key and key-rotation read path.

- [x] **P02 Session and abuse protection**
  `GET /v1/me/sessions`, `DELETE /v1/me/sessions/{id}`, `POST /v1/auth/logout-all`. Firebase App Check: verify the `X-Firebase-AppCheck` header on auth endpoints, Live join and swipe (`APP_CHECK_ENFORCE` flag; fake verifier in tests). Kill switch `login_enabled` in app_config. Firebase handles SMS-pumping limits on its side; set its SMS region policy to India only.
  Done when: tests for listing/revoking own sessions only (IDOR), attestation rejection, App Check missing/invalid when enforced → NOT_ELIGIBLE; login kill switch works.

- [x] **A02 Age check**
  AgeCheckProvider interface + MockAgeCheckProvider (passes if DOB ≥ 18). `VerifiedAdultGuard`. Under-18 DOB → account blocked from onboarding with a clear error.
  Done when: guarded routes return NOT_ELIGIBLE until passed.

- [x] **A03 Profile, prompts, interests, preferences, consents**
  Endpoints in BACKEND.md §5. zod DTOs in `packages/shared`. `GET /v1/me` returns own data + limits left today. `completed_at` set when name, DOB, gender, intent, city, ≥1 prompt, 3–6 interests, preferences, consents and ≥2 approved photos exist.
  Done when: tests for validation and completion logic; `/v1/me` never returns phone to anyone but the owner.

- [x] **P03 Data rights and retention (India DPDP Act 2023)**
  Consents store doc + version + timestamp + IP; `GET /v1/legal/current` returns current versions; app must re-ask when a version changes. `POST /v1/me/consents/withdraw` (withdrawing terms/privacy = start account deletion). `POST /v1/me/export` → async job builds a JSON of everything we hold about the user → 24 h signed download URL. `POST /v1/me/grievances {category, message}` stored with status and a 7-day due date (IT Rules, February 2026), visible in admin. Nightly retention jobs for every row in DATABASE.md §6.
  Done when: export contains own data only and never another user's phone/DOB/decisions; each retention job has a test with backdated rows.

- [x] **A04 Photo pipeline**  (BACKEND.md §9)
  Signed upload, BullMQ processing job (EXIF strip, resize, thumb, blurred variant), ImageModerationProvider mock, states, signed GET URLs, reorder, delete.
  Done when: test proves EXIF GPS removed; unapproved photos never appear in any other user's response; blurred variant generated.

- [x] **T01 Dev seed + bot users**
  `pnpm --filter @mila/api seed:dev` creates 200 fake users across the 4 cities with varied gender, age, intent, interests, preferences and 2–6 approved photos (generated placeholder portraits run through the real photo pipeline; never real people's photos). `pnpm --filter @mila/api bots -- --mode audio --count 50` runs fake clients that join the live queue and heartbeat. Dev only: refuses to run when NODE_ENV=production.
  Done when: Discover returns candidates for a fresh account; 50 bots pair with each other.

## Phase 2 — Mobile foundation

- [x] **M01 Mobile scaffold**
  `apps/mobile`: Expo (latest SDK), TypeScript, Expo Router with tabs Discover / Live / Matches / You, design tokens copied from `docs/design/prototype-v3.html` (colors, fonts, radii, motion curves), Reanimated + Gesture Handler, TanStack Query, secure token storage (expo-secure-store), API client with auto refresh, `@react-native-firebase/app`, `/auth`, `/app-check`, `/messaging` (so this needs an **Expo dev build**, not Expo Go; ARM64 + x86 builds), `EXPO_PUBLIC_API_URL`, mock mode flag.
  Done when: app runs on iOS simulator and Android emulator; tab shell matches the prototype.

- [ ] **M02 Onboarding screens wired**  — PARTIAL (2026-12-25): Firebase phone sign-in and App Check are built and stay off until the Firebase files exist (docs/guides/firebase.md). Needs one check on a real phone.
  Welcome, phone, OTP, age check, photos + name + prompt + interests, preferences, ground rules — matching prototype-v3. Photo upload via signed URL.
  Done when: a new user can go from install to the Discover tab against the local API.

## Phase 3 — Discover

- [x] **D01 Quota service**
  `UsageService.consume(userId, kind)` using the conditional UPDATE pattern; IST date; limits from app_config.
  Done when: concurrency test with 50 parallel requests never exceeds the limit.

- [x] **D02 Candidates + ranking**  (BACKEND.md §7)
  Done when: tests prove every hard filter in both directions; blocked/paused/unverified users never appear; cursor pagination stable.

- [x] **D03 Swipe, mutual match, undo**  (DATABASE.md §4.1)
  Done when: simultaneous mutual likes create exactly one match; retries with the same Idempotency-Key don't double-count quota.

- [x] **M03 Discover UI**
  Photo card deck with drag/flick, LIKE/NOPE stamps, tap zones for photo/prompt slides, profile sheet, undo, quota pill, empty states, "It's a match" screen — all as in prototype-v3. Optimistic UI with rollback on error.
  Done when: 60 fps drag on a mid-range Android; matches the prototype visually.

## Phase 4 — Matches and chat

- [x] **C01 Realtime gateway**  (BACKEND.md §6)
  Socket.IO `/rt`, JWT handshake auth, Redis adapter, per-user rooms, event envelope, presence.
  Done when: two API instances deliver events to a user connected to either.

- [x] **C02 Matches + chat API**
  List, cursor messages, send with client_msg_id, read receipts, unmatch, block enforcement, text filter on first 20 messages.
  Done when: blocked users get no delivery and no error that reveals the block.

- [ ] **C03 Push notifications**  — PARTIAL (2026-12-25): server and app are built and stay off until the Firebase project exists (docs/guides/firebase.md). Needs one check on a real phone.
  Token registration, outbox → FCM. Payloads contain no names or message text ("You have a new message").
  Done when: unit tests on payload content; manual test on one device.

- [x] **M04 Matches + chat UI**
  New-matches row, message list with source labels, chat screen with typing indicator and read state, report/block sheet.

- [ ] **M06 Automated phone tests (Maestro)**
  Maestro flows run on the Android emulator against the local API + seed: onboarding to Discover, swipe to match, send a chat message, report and block. Extend with a random-chat flow after M05.
  Done when: `pnpm test:mobile` runs all flows green twice in a row.

## Phase 5 — Live modes (audio match + random chat)

- [x] **L01 Live queue + matcher**  (BACKEND.md §8)
  Join/leave endpoints, eligibility checks, Redis tickets + heartbeat, matcher worker with leader lock, Lua claim, session creation, 24 h recent-pair rule, relaxation after 20 s, timeout after 60 s, kill switches.
  Done when: simulated 200 users produce no user in two sessions, no blocked pair, no pair outside preferences; p50 pairing < 10 s in the simulation.

- [x] **L02 Session state machine + decisions**
  States and transitions in DATABASE.md; server-only transitions; decision window; mutual continue → match; reveal real photos only after match.
  Done when: duplicate/late/out-of-order decision requests can't create two matches or change a closed session.

- [ ] **L03 LiveKit audio**  — PARTIAL (2026-12-25): works end to end on a real LiveKit server with two test clients (`e2e:audio`, also in CI). Needs the check on two real phones.
  Room create (no recording/egress), audio-only tokens (2 min TTL), webhook signature check, start on both joined, 15 s connect timeout, delayed end job, quota consumed only on start.
  Done when: integration test with livekit dev server; failed connects use no quota.

- [x] **L04 Random chat sessions**
  Socket messaging, filter, persistence, 5 min timer, skip, early like, end → decision.
  Done when: filtered messages never reach the partner; skip ends the session for both.

- [ ] **M05 Live UI**  — PARTIAL (2026-12-25): all screens and LiveKit audio are built. Needs the check on two real phones.
  Live tab tiles, preference line, matching radar screen, found card, audio call screen (LiveKit RN SDK, mic permission flow, waveform from audio level, timer ring, icebreakers, mute/speaker/report/leave), decision screen with unblur, random chat screen (session bar, like, skip, end) — as in prototype-v3. Handle app backgrounding: leaving the app during a call ends it after 10 s.
  Done when: two real phones complete an audio match and a random chat end to end against staging.

- [x] **L05 Live safety tests**
  Report during call/chat ends session and blocks; restricted users can't join; kill switch drains queue; rate limits enforced.

## Phase 6 — Safety, account, admin

- [x] **S01 Blocks + reports + evidence**  (BACKEND.md §10)
- [x] **S02 Auto-moderation rules + restriction guard**
- [x] **S03 Pause and delete account + 30-day purge job**
- [x] **S04 Admin console** (`apps/admin`, built with Vite instead of Next.js; report: docs/reports/S04-S05.md): login with TOTP MFA, report queue, user view, actions, appeals, app_config + kill switches, audit log viewer. Every admin action writes audit_events.
- [ ] **S05 Legal and store compliance in the app**  — PARTIAL (2026-12-25): everything is built with draft texts. Needs the lawyer's review and the grievance officer's name (docs/legal/README.md).
  Terms, Privacy Policy and Community Guidelines screens (texts from `docs/legal/`, versioned) shown and accepted in onboarding and reachable from You → Settings. In-app account deletion plus a public web page for deletion requests (required by both stores). Report and block reachable from every profile, live session and chat (Apple guideline 1.2). Grievance officer contact shown in Settings.
  Done when: a reviewer can find each of these within two taps; consent versions recorded.

## Phase 7 — Hardening and beta

- [ ] **H01 Observability + alerts**: OpenTelemetry traces, Sentry (API + mobile, with PII scrubbing), metrics: queue wait, pairing rate, connect success, match rate, report rate. Alerts that notify ace: API error rate, p95 latency, DB CPU/connections, failed jobs, outbox backlog, OTP spend, spike in reports.
- [ ] **H02 Security pass**: tests for IDOR on every `:id` route, photo URL leakage from Live/Discover, rate-limit bypass, JWT tampering, admin privilege escalation. `pnpm audit` clean of high/critical. Add secret scanning (gitleaks) and dependency scanning to CI. Work through the OWASP ASVS level 2 checklist and record results in `docs/security/asvs.md`. An external penetration test happens before public launch (ace arranges).
- [ ] **H03 Load tests** (k6): swipe quota under concurrency, matcher with 1,000 queued users, chat fan-out.
- [ ] **H04 Beta deploy (Oracle Free + Supabase + Cloudflare + Firebase)**  (BACKEND.md §13)  — PARTIAL (2026-12-25): `infra/beta/` runs a staging server with fake people (docs/guides/go-online.md). Still open for real users: Supabase + RLS, R2, Cloudflare Tunnel + WAF, Firebase, encrypted backups + restore drill.
  `infra/beta/`: multi-arch Dockerfiles (ARM64), docker-compose for api, worker, redis, livekit, caddy, cloudflared; cloud-init/bootstrap script for the Oracle VM (Docker, unattended-upgrades, SSH key only, host firewall with only LiveKit ports open); deploy script (build → push to GitHub Container Registry → pull on VM → `prisma migrate deploy` via DIRECT_DATABASE_URL → restart). Supabase: Data API off, RLS on every table with no policies (migration). R2 private bucket + presigned URLs. Cloudflare: Tunnel for `api.<domain>`, WAF managed rules + rate-limit rule on `/v1/auth/*`, DNS-only records for LiveKit/TURN. LiveKit config with TURN/TLS. Secrets only in a root-owned `.env` on the VM (never in git), listed in `infra/beta/SECRETS.md` by name only. Nightly encrypted `pg_dump` to R2 + documented restore drill. Uptime check.
  Done when: two phones on mobile data (not Wi-Fi) complete an audio call through TURN; API port is unreachable except via Cloudflare; anon key cannot read any table; restore drill done.
- [ ] **H06 Incident and breach response**: `docs/security/incident-runbook.md`: severity levels, who does what, how to revoke all sessions, rotate keys and disable modes via kill switches, evidence preservation, and DPDP breach notification to the Data Protection Board and affected users. Run one tabletop drill on staging.
- [ ] **H07 Store privacy labels**: build `docs/compliance/data-inventory.md` (every field, why, where stored, retention, who can see it) and from it the App Store privacy details and Google Play Data safety answers. 18+ age rating on both stores.
- [ ] **H05 Beta build**: EAS builds for internal testing (TestFlight + Play internal track).

---

## Not for Antigravity

**ace (owner):** GitHub repository (unblocks F07, and hosts container images); a domain name (Cloudflare Registrar is simplest); Oracle Cloud account (choose home region Mumbai or Hyderabad — the free ARM VM only exists in the home region and it can't be changed; upgrade to Pay-As-You-Go with a budget alert); Supabase project in Mumbai; Cloudflare account; Firebase project (Blaze plan with a budget alert, needed for phone-login SMS beyond the tiny free quota; add the Android app and iOS app + APNs key); Apple Developer ($99/yr) and Google Play Console ($25); age-verification vendor choice; grievance officer + contact email; lawyer review of legal texts before beta; moderators for beta; external pen test before public launch. Later: Google for Startups credits for the move to Google Cloud.

**Claude:** draft Privacy Policy, Terms of Service, Community Guidelines and data inventory into `docs/legal/` for the lawyer to review (before S05); review every task.
