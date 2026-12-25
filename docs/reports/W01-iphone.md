# W01: the whole app on an iPhone, in Safari

Built by Claude in the cloud, 2026-12-25, on top of PR 2. Not in TASKS.md: ace asked for it directly.

## What was built

- **The app in the browser.** Browser versions of the microphone, call audio, partner level and token store; the
  native builds keep their own. Home Screen icon, keyboard-aware height, safe areas, screen kept on during calls.
- **One container with everything** (`Dockerfile`, `infra/one/`): web app, API, workers, Postgres, Redis, LiveKit and
  test people behind one address. Call audio runs over TCP through the platform's TCP proxy. Secrets are made on the
  first start. A waiting page says which setting is missing. Staging only.
- **Test people** now echo your voice in calls, like you back, tap Like in random chat and answer messages. The dev
  seed has drawn portraits instead of silhouettes. `audio-e2e` still uses steady tones.
- **A one-file demo** (`apps/mobile/scripts/demo-page.mjs`) for a private preview page; everything in it is simulated.
- **Polish** of the existing screens towards prototype-v3, in light and dark and down to 553 px height.

## Bugs found and fixed

- A second Live search could jump back into the session that had just ended (old answer kept in the cache).
- "Skip to next" went back to the Live tab. It now searches for the next person.
- Ending your own chat said "They left the chat". Calls and chats now say who left.
- Back from a new match's chat said "Matches" but went elsewhere.
- Demo mode offered the decision after leaving early. It now follows the server: only a full session does.

## Checks run

- Lint and typecheck: pass. Tests: 62 API and 22 mobile pass.
- The final image, limited to 1 GB and 1 CPU, driven by Chromium in iPhone emulation: sign-in, swipe match, a full
  60-second call with sound both ways **over TCP only**, decision, match, chat reply. About 360 MB in use, ready about
  35 seconds after a first start.
- On earlier builds of the same image: sign-up with two uploaded photos, likes, random chat, skip, leaving early, and
  a call between two signed-in people who heard each other.

## Not checked

- **A real iPhone and real Safari.** Chromium stands in for it here.
- **Railway itself.** Its site can't be reached from the cloud container; its proxy was imitated locally.

## Notes for later

- The web build keeps its refresh token in localStorage. That is fine for fake people on a test server; a public web
  app needs an httpOnly cookie.
- Proposal for TASKS.md: add W01 as done, and a line for two phones in Safari as an early form of the L03 call test.
