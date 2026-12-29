# Free, Premium and Super Premium

Built by Claude in the cloud on 2026-12-30 at ace's request, on top of `S06-admin-panel.md`.

| | Free | Premium | Super Premium |
|---|---|---|---|
| Voice calls a day | 2 | 10 | 30 |
| Filters | Gender, age | + city, looking for, interests, blue check | + religion, same answers as you |
| Share of the 8 filters | 2 | 6 (75%) | 8 (100%) |

Swipes (20) and random chats (10) are the same for everyone. Staff can change each number of calls in Settings.

## How it works

- `packages/shared/src/plans.ts` lists the filters and the plan each one needs. The API refuses a filter above the plan
  (`NOT_ELIGIBLE`, reason `PLAN_REQUIRED`) and ignores saved ones when the plan is over. They come back with the plan.
- Discover (SQL) and Live (tickets) use the same filters, in both directions, like gender and age.
- Super Premium time runs first and Premium time waits behind it, so upgrading loses no paid day. No job has to run when time is over.
- Staff give either plan on a person's page. The Premium page and Overview show who has which.
- App: Filters and Plans screens, both from You, Discover and Live. Plans shows no price and no way to pay.
- Seeded test users: Nikhil has Super Premium and Anjali has Premium for a year. In the offline demo, Plans has buttons to try each one.

New migration `20261229200000_plans`. No new dependencies.

## Religion

A new optional answer with a consent of its own. The existing private answers (faith, children, smoking, drinking) promise that
nobody sees them, so they are not used for filters. The consent says plainly that someone who filters by religion can work out
the answer. It is never on a profile or in another person's data, is erased with the account, is in Download my data, and the audit
log records only that consent was given or withdrawn. The privacy notice is now version 2026-12-30, so everyone agrees again.

## Changed on purpose

- City and "looking for" were filters for everyone. They are now Premium. The app used to save a person's own city as a filter
  without asking, so the migration clears both for everyone.
- Live used to drop the city filter after 20 seconds of waiting. A filter someone chose now stays. BACKEND.md §8 says otherwise:
  proposal to update it.
- Free calls went from 5 to 2 a day. The migration keeps a different number if staff had set one. DATABASE.md §3 (seed values) needs the
  same update.

## Not built

- Payments. Price, period, provider and refund rules are not decided. A provider can write to the same two tables.
- Video calls. MILA has voice calls only.

## Open questions for ace

1. Price and length of each plan, and the payment provider.
2. A lawyer should read the religion consent and the changed privacy notice before launch.
