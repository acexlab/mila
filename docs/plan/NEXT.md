# NEXT — check the rebuild on ace's PC, then L03 mobile audio

Read `.agent/rules/mila.md` first.

The code was rebuilt by Claude after the laptop was lost. See `docs/reports/REBUILD-2026-12-09.md`.

## Part 1 — R01 Verify the rebuild (no code changes unless something fails)

1. Follow `README.md` from step 2 to step 7 on this Windows PC.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`. All must pass.
3. On the Android emulator: sign in with `99990 00001`, swipe a few cards, open a match chat, join a
   random chat from a second account if you can (a second emulator works), and check the You tab.
4. Write `docs/reports/R01.md`: what you ran, the results, screenshots in `docs/reports/R01/`, and any
   fix you had to make (keep fixes small and explain each one). Stop for review.

## Part 2 — L03m LiveKit audio on the phone (new branch from main, only after R01 is approved)

- Add `@livekit/react-native` and `@livekit/react-native-webrtc` with `npx expo install` and their Expo
  config plugin. Rebuild the dev client.
- In `src/app/live/call/[id].tsx`: when the session state is `connecting` or `active`, call
  `POST /v1/live/sessions/:id/token`, connect to the room audio-only, publish the microphone, subscribe to
  the partner. Mute and speaker buttons control the real tracks. Disconnect on leave, report, timer end,
  app background for more than 10 s, and screen unmount.
- Ask for the microphone permission just before the first call, with a short explanation screen. If the
  user says no, leave the queue and explain how to turn it on.
- Waveform: drive the bars from the partner's audio level.
- Never record, never enable egress, never log tokens.
- Done when: two emulators (or emulator + phone) complete a 1-minute audio match against the local
  LiveKit dev server, both reach the decision screen, and a mutual yes creates one match. Report in
  `docs/reports/L03m.md` with screenshots.
