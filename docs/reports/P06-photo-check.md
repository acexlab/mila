# P06: photo check and the verified badge

Built by Claude in the cloud, 2026-12-27, on top of PR 4. ace asked for photo verification that earns a verified badge.
It is not in TASKS.md yet.

Before this, the blue check was fixed to "on" for every person in Discover, and on your own page it only meant that the
date of birth had been typed in. Now nobody has it until a selfie has been compared with their photos.

## How it works

1. On **You**, the person agrees to the check and gets a pose, picked at random by the server from eight. An old or
   stolen picture will not show it.
2. They take a selfie with the front camera within 10 minutes. The gallery is not offered in the app.
3. A person on staff compares the selfie and the pose with the profile photos, and approves or rejects it with a reason.
4. The selfie file is deleted right after the decision.

The badge belongs to the photos, not the account. It shows only while every approved photo was in a check, so a new
photo takes it away until the next selfie, and deleting that photo brings it back.

No face recognition and no outside company is involved, so it costs nothing per check. A paid service could replace
step 3 later behind `PhotoCheckService.decide`; that would send face photos to another company, so it is ace's choice.

## Privacy and safety

- Separate consent with its version stored. "Remove My Photo Check" deletes the selfie, the badge and the records.
- Selfies nobody reviewed are deleted within 7 days. Deleting the account deletes them at once.
- If storage is down, the file stays on a list and the clean-up tries again.
- EXIF and GPS are removed. Other people get only `verified: true` or `false`.
- Looking at a selfie and every decision are written to `audit_events`. The export includes the checks.
- The database allows one open check per person. A reviewer verifies only the photos they saw.

## Off until staff can review

`app_config.photo_check_enabled` is **false** by default, so real people are not asked for a selfie that nobody looks at.
The staff website is not on GitHub yet. When it is, it needs one page on top of three functions that are ready and tested
in `PhotoCheckService`: `queue()`, `open(staffId, id)` and `decide(staffId, id, decision)`. There are no staff routes
in this change, so nothing new is exposed.

`TEST_SELFIE_REVIEW=true` is for test servers and is refused in production: it approves every selfie after a few seconds,
so the flow can be tried without staff. The one-container test server sets it, and gives two in three fake people a badge.

## Checks run

- Lint, typecheck and all tests: see the pull request. 14 new API tests, 4 new app tests, 1 for the environment.
- Chromium in iPhone emulation against the real API with Postgres and Redis: consent, pose, camera request, preview,
  send, review by the test reviewer, badge, and removal.

## Not checked

- A real iPhone or Android camera. In Safari the page asks for the front camera; a computer offers a file instead.
- A browser cannot fully prevent someone from sending a prepared picture. The random pose and the reviewer are the guard.

## Open questions and proposals

- The Privacy Notice and Terms must describe the selfie check before it is switched on. The current draft says nothing
  about it, and a lawyer should review the consent text.
- DATABASE.md says that MILA stores no raw selfie **video** for the age check. This is a separate photo check that keeps a
  still picture only until it is reviewed. The plan should say so.
- The badge is not an age or ID check. The app says "Photos checked against a selfie" and nothing more.
- The badge does not change ranking, and the Live screens do not show it. Both are possible later.
- For the plan: add P06 to TASKS.md, `photo_checks` and `profile_photos.verified_at` to DATABASE.md, and the three
  `/v1/me/photo-check` routes to BACKEND.md §5.
