# P05: personal questions, and recommendations that come from them

Built by Claude in the cloud, 2026-12-25, on top of PR 3. ace asked for it directly: account creation should ask many
personal questions, and everything after it should visibly come from the answers. It is not in TASKS.md yet.

## What was built

- **Sign-up asks 12 to 17 questions**, one tap each. Everyone gets 12 (one depends on what they are looking for), then
  one follow-up for each kind of interest they picked, up to 5. At least 8 need an answer.
- **"This is you"** reads the answers back. People mark up to three that matter most; those count four times.
- **Four private questions** (children, faith, smoking, drinking) are optional and have their own consent.
- **Discover** ranks by how well the answers fit, and each card says what the two people share.
- **Audio match and random chat** pair the best fit in the queue. Icebreakers come from what the pair share.
- **Matches and chats** show the same lines, with questions to start with.
- **You** has "Your answers" and "Private answers", to change or delete them later.

## How the matching works

`packages/shared/src/match-questions.ts` holds the questions and the only scoring code; Discover and the Live matcher
both use it. The fit is 0 to 1, and 0.5 when nothing is known, so people who joined earlier are not pushed down. It
adds up to 100 points to the score in BACKEND.md §7 and to the pair score in §8. The hard filters did not change.

## Privacy

- Other people see an answer only when they gave the same one. Nobody sees a list of someone's answers, or a score.
- Private answers are read only by the scoring code and by their owner. No response about another person contains one.
- The database itself refuses a private answer without consent, and deletes the answers when consent is withdrawn.
- Saving answers is limited to 30 times a day, so nobody can keep changing them to find out someone else's.
- The data export and the 30-day purge include all of it.

## Checks run

- Lint, typecheck and all tests: see the pull request.
- Chromium in iPhone emulation, light and dark: the whole sign-up in the demo, and again against the real API with
  Postgres, Redis and seeded people, including photo uploads, Discover and a random chat with a test person.
- Fixed on the way: in the demo, three people shared one id, so liking one made all three disappear.

## Not checked

- A real iPhone and real Safari.
- How good the matches feel with real people. The weights are a first guess and need real use to tune.

## Open questions and proposals

- The Privacy Notice draft now covers these answers and the separate consent. A lawyer still has to read it.
- Private answers are stored like the rest of the profile, not encrypted per field as phone numbers are. Worth
  deciding in H02.
- Sign-up asks for the general consent last, after the profile and questions. For the DPDP Act it should probably come
  first; a lawyer should say.
- For the plan: add P05 to TASKS.md, the three new tables to DATABASE.md, and the new score to BACKEND.md §7 and §8.
