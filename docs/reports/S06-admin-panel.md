# Admin panel: super admins, people, premium, numbers

Built by Claude in the cloud on 2026-12-29 at ace's request, on top of the staff website in `S04-S05.md`.

## What was built

- **Super admin.** A third staff role. Only super admins add staff, change roles, make new passwords and switch people off, on the
  new Staff page. Every such change needs a fresh code from their own authenticator app. Nobody can change their own account, and
  changes run one at a time, so one super admin always stays. Admins keep what they had, plus the pages below.
- **People.** All accounts, newest first, with search by first name and filters for account state and city. Admins only. No phone
  numbers. The audit log records that a name was searched, not the name.
- **Premium.** Who has it, whose time ends within 7 days, whose ended or was cancelled, and who never had it. Staff add paid time
  (rupees and a payment reference that works once) or free time, and can cancel at once. It ends by itself when the time is over.
- **Overview.** People, use in the last 7 days, and premium.
- **Test server.** The one-container server did not serve the admin website at all; `/admin/` showed the app. Fixed, with a check in
  CI. `ADMIN_PASSWORD` creates the first super admin.

`pnpm staff` also knows `role`, `first` and the role `super_admin`. No new dependencies. New tables: `memberships` and
`membership_entries`.

## Changed on purpose

S04 said staff can't be created over the network. Now a super admin can. The fresh authenticator code is there so that a stolen or
unattended session is not enough.

## What premium does not do yet

It takes no payments, sends no refunds and changes nothing in the app. A payment provider can write to the same two tables.

## Open questions for ace

1. What does premium include, what does it cost, and for how long?
2. How do people pay? Google Play in India allows another payment system next to its own, for 4 points less fee. Apple requires its
   own in-app purchase for features inside an iPhone app; whether India has an exception was not confirmed.
3. Refund and cancellation rules, for the terms.
4. How long payment records must be kept: a question for the lawyer or accountant. The privacy draft now mentions them and has a
   new version date, so everyone is asked to accept it again.

## Proposed changes to the plan

`DATABASE.md`: add `super_admin` to `user_role`, and the two tables.

## Checks

- New tests in `admin-panel.e2e.spec.ts`; the full run is in the pull request.
- Used in a real browser against the real API: first sign-in, search and filters, paid premium, cancelling, a wrong code, adding and
  switching off a moderator, what a moderator sees, and a phone-sized screen.
- Not checked: a real Railway deploy.
