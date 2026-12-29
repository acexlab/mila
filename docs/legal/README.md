# Legal texts

**Drafts written by Claude, not legal advice. A lawyer in India must review them before any real person joins.**

`terms.md`, `privacy.md` and `guidelines.md` are the only place to edit the texts. The app and the public pages
(`/legal/terms`, `/legal/privacy`, `/legal/guidelines`, `/legal/delete-account`) are made from them.

To change a text: edit it, change `version:` to the date, run `pnpm --filter @mila/shared legal`, then seed the
database (`pnpm --filter @mila/api seed`). Everyone is asked to accept the new version the next time they use MILA.
Only headings (`##`), paragraphs and `-` lists are supported.

`status: draft` shows a "Draft" note, and the API refuses to start in production. Change it to `status: final`
only after the lawyer has approved the text.

## ace fills in

| Setting on the server | What it is |
| --- | --- |
| `OPERATOR_NAME` | The company or person who runs MILA |
| `GRIEVANCE_OFFICER_NAME` | A named person living in India |
| `GRIEVANCE_EMAIL` | An address someone reads every day |

## Questions for the lawyer

1. IT Rules 2021 as amended in February 2026: acknowledge a complaint in 24 hours, resolve it in 7 days, remove
   intimate or faked images in 2 hours, act on court or government orders in 3 hours. Is the wording right, and which
   other duties apply to MILA (for example the reminder of rules to users, and labels for AI-made content)?
2. DPDP Act 2023 and Rules 2025: most duties start in May 2027. Do the notice, the consent screen and the right to
   nominate meet them now? Is the notice needed in Malayalam and the other listed languages?
3. Phone number and date of birth are collected before the consent screen. The welcome screen links to the notice.
   Is that enough, or must consent come first?
4. Retention: what exactly must be kept for one year or longer, and may it be kept after an account is deleted?
   Security logs have no end date in the code yet.
5. Storage outside India by Google Firebase and Cloudflare.
6. Limits of liability, the choice of Kerala courts, and consumer law.
7. The age check trusts the date of birth a person types. Is that enough for an 18+ dating service?
