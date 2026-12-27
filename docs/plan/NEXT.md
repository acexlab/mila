# NEXT — call between two phones, then what a closed beta needs

Read `.agent/rules/mila.md` first. State of the code: `docs/reports/R01.md`.

## Part 1 — ace: two phones, one minute (docs/guides/go-online.md)

Done when both phones hear each other on mobile data, both reach the decision screen, and a mutual yes makes one
match. This closes L03 and M05. Write down the phone models and anything odd (echo, wrong speaker, delay).

## Part 2 — before any real person joins, in this order

1. **S05** legal and store screens (Claude drafts the texts in `docs/legal/`, a lawyer reviews them).
2. **S04** admin console: reports, restrictions and grievances need a person who can act on them.
3. **M02 / C03** Firebase phone sign-in, App Check and push in the app. Needs ace's Firebase project.
4. **H02** security pass, **H01** alerts, **H06** incident runbook, **H07** store privacy labels.
5. **H04** second half: Supabase, R2, Cloudflare, backups and a restore drill.
6. **M06** phone tests and **H03** load tests.
