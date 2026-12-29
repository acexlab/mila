# NEXT — call between two phones, then what a closed beta needs

Read `.agent/rules/mila.md` first. State of the code: `docs/reports/R01.md`, then `docs/reports/S04-S05.md`.

## Part 1 — ace: two phones, one minute (docs/guides/go-online.md)

Done when both phones hear each other on mobile data, both reach the decision screen, and a mutual yes makes one
match. This closes L03 and M05. Write down the phone models and anything odd (echo, wrong speaker, delay).

## Part 2 — before any real person joins, in this order

1. **ace:** a lawyer reviews `docs/legal/` (questions are in its README), and ace names the grievance officer. Closes S05.
2. **ace:** create the Firebase project (docs/guides/firebase.md), then check SMS sign-in and notifications on a phone. Closes M02 and C03.
3. **H02** security pass, **H01** alerts, **H06** incident runbook, **H07** store privacy labels.
4. **H04** second half: Supabase, R2, Cloudflare, backups and a restore drill.
5. **M06** phone tests and **H03** load tests.
