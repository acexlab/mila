---
trigger: always_on
---

# MILA — rules for the coding agent

MILA is an 18+ dating app for Kerala with three ways to meet: Discover (ranked photo swiping), Audio match (1-minute random voice call with a compatible person) and Random chat (5-minute text session). Claude is the project manager and reviewer. You write the code.

## How to work

1. Work from `docs/plan/TASKS.md`, top to bottom, **one task at a time**. Do not start the next task until Claude has reviewed the last one.
2. Before each task, read this file, then the documents listed under the task's **Read** line, plus `docs/plan/DATABASE.md` and `docs/plan/BACKEND.md` sections it touches.
3. Create branch `task/<ID>-<short-name>` from `main`.
4. Write tests for every "Done when" check. A task without passing tests is not done.
5. Write `docs/reports/<ID>.md`: what you built, the exact commands you ran and their output, anything you skipped, open questions.
6. Tick the task box in TASKS.md, commit, and **stop**.
7. Never push, merge, deploy or delete branches unless ace tells you to.

## Product decisions are not yours

- If the plan is silent or unclear, do the simplest thing that keeps every rule below, and list it under **Open questions** in the report. Do not invent features, screens, limits or copy.
- The target UI is `docs/design/prototype-v3.html`. `apps/prototype/` is an older design kept only for reference.
- Do not change the plan documents. Propose changes in the report.

## Rules that must never be weakened

**Server is the authority.** Quotas, timers, session state, matches and decisions are decided by the server only. The app displays them; it never decides them.

**Privacy**
- Never return phone number, birth date (only age), exact location, age-check data, reports about a user, or another user's live decision to anyone but the owner (phone) or admins.
- API responses use explicit DTOs. Never serialize a Prisma model directly.
- Only `approved` photos are ever served, through short-lived signed URLs.
- Live modes (audio and random chat) only ever send `blurred_key` URLs until a match exists. The blur is made on the server; never send an original and blur it with CSS.
- Never log OTP codes, tokens, phone numbers or message bodies.

**Safety**
- Audio is never recorded. No LiveKit egress or recording, ever.
- Blocks are checked in both directions on every read path (Discover, Live pairing, chat, push). Never reveal that someone blocked you; blocked sends fail silently or with a generic error.
- A report always also blocks.
- Random chat messages and the first 20 match messages go through the text filter before delivery.
- Kill switches in `app_config` are checked on every Live join and by the matcher.

**Correctness**
- Critical rules are enforced by the database (unique and partial unique indexes, check constraints), not only by code: one swipe per pair, one active match per pair, one active live session per user, one decision per user per session, unique `client_msg_id` per sender.
- Quotas are consumed with the conditional `UPDATE ... WHERE used < limit RETURNING` pattern inside the command's transaction. Daily limits use the calendar day in `Asia/Kolkata`.
- State-changing POSTs that can be retried accept `Idempotency-Key`.
- Side effects (sockets, push) go through the outbox, written in the same transaction as the change.
- Every admin or moderator action writes `audit_events`.

## Code standards

- TypeScript strict everywhere. No `any` without a comment explaining why.
- zod schemas live in `packages/shared` and are reused by the app and the API.
- Error responses use `{error:{code, message, retryable, correlationId}}` with the codes in BACKEND.md §5.
- No secrets in git. Use `.env` (git-ignored) and keep `.env.example` with placeholders only.
- Add a dependency only when the task needs it, and name it in the report.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you stop.
