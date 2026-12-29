import { legalText, type LegalContact, type LegalDocument } from '@mila/shared';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;');

const layout = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · MILA</title>
<style>
:root{color-scheme:light dark;--bg:#f6f4f0;--fg:#17211f;--muted:#5c6764;--link:#b23a24;--line:#ddd8cf}
@media(prefers-color-scheme:dark){:root{--bg:#0f1716;--fg:#eef2f0;--muted:#a3afab;--link:#ff9a80;--line:#2a3533}}
body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.6 system-ui,sans-serif}
main{max-width:38rem;margin:0 auto;padding:2rem 1.25rem 4rem}
h1{font-size:2rem;line-height:1.15;margin:1rem 0 .25rem}h2{font-size:1.2rem;margin:2rem 0 .5rem}
li{margin:.35rem 0}a{color:var(--link)}.muted{color:var(--muted)}
.draft{border:1px solid var(--line);border-radius:.75rem;padding:.75rem 1rem}
nav{border-top:1px solid var(--line);margin-top:3rem;padding-top:1rem;display:flex;flex-wrap:wrap;gap:.5rem 1.25rem}
</style>
</head>
<body><main>
<strong>MILA</strong>
${body}
<nav><a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a><a href="/legal/guidelines">Guidelines</a><a href="/legal/delete-account">Delete your account</a></nav>
</main></body>
</html>`;

export function legalPage(doc: LegalDocument, contact: LegalContact | null): string {
  const t = (s: string) => esc(legalText(s, contact));
  const sections = doc.sections.map((s) => {
    const blocks = s.blocks.map((b) => ('p' in b ? `<p>${t(b.p)}</p>` : `<ul>${b.list.map((i) => `<li>${t(i)}</li>`).join('')}</ul>`));
    return `${s.heading ? `<h2>${t(s.heading)}</h2>` : ''}${blocks.join('\n')}`;
  });
  return layout(
    doc.title,
    `<h1>${esc(doc.title)}</h1>
<p class="muted">Version ${esc(doc.version)}</p>
${doc.draft ? '<p class="draft">Draft for testing. A lawyer has not approved this text yet.</p>' : ''}
${sections.join('\n')}`,
  );
}

/** Google Play and the App Store need a way to ask for deletion without opening the app. */
export function deletionPage(contact: LegalContact | null): string {
  const mail = contact
    ? `<p>Write to <a href="mailto:${esc(contact.email)}?subject=Delete%20my%20MILA%20account">${esc(contact.email)}</a> with the phone number you signed up with. We will ask you to confirm that the number is yours, and then delete the account.</p>`
    : '<p>The email address for requests is not set up on this test server yet.</p>';
  return layout(
    'Delete your account',
    `<h1>Delete your MILA account</h1>
<h2>In the app</h2>
<p>Open MILA, go to You, tap Delete Account and confirm. This works at once.</p>
<h2>Without the app</h2>
${mail}
<h2>What happens</h2>
<ul>
<li>Your profile disappears at once, your matches end, and you are signed out everywhere.</li>
<li>After 30 days we erase your phone number, date of birth, photos, profile, preferences, likes and messages. You can't undo this.</li>
<li>We keep reports and their evidence, moderation decisions, complaints and security logs under a code instead of your phone number, where the law requires it or to protect other people.</li>
</ul>
<p>The <a href="/legal/privacy">Privacy Notice</a> has the details.</p>`,
  );
}
