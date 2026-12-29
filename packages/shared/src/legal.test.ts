import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { LEGAL_DOCS, LEGAL_VERSIONS, legalText, parseLegalMarkdown } from './index';

const dir = path.join(__dirname, '../../../docs/legal');

test('the generated texts match docs/legal', () => {
  for (const doc of ['terms', 'privacy', 'guidelines'] as const) {
    assert.deepEqual(LEGAL_DOCS[doc], parseLegalMarkdown(readFileSync(path.join(dir, `${doc}.md`), 'utf8')), `${doc}: run pnpm --filter @mila/shared legal`);
    assert.equal(LEGAL_VERSIONS[doc], LEGAL_DOCS[doc].version);
  }
});

test('parses headings, paragraphs and lists, and refuses anything else', () => {
  const head = '---\ntitle: T\nversion: 2026-01-02\nstatus: draft\n---\n';
  assert.deepEqual(parseLegalMarkdown(`${head}\nIntro one\nstill one.\n\n## A\n\n- x\n- y\n  more y\n`), {
    title: 'T', version: '2026-01-02', draft: true,
    sections: [{ heading: null, blocks: [{ p: 'Intro one still one.' }] }, { heading: 'A', blocks: [{ list: ['x', 'y more y'] }] }],
  });
  for (const bad of ['### deep', '| a | b |', 'a **bold** word', '[a](http://b)']) assert.throws(() => parseLegalMarkdown(`${head}\n${bad}\n`));
  assert.throws(() => parseLegalMarkdown('no header'));
});

test('fills in the operator and grievance officer, or says they are missing', () => {
  const t = 'Run by {{operator}}. Write to {{officer}} at {{email}}.';
  assert.equal(legalText(t, { operator: 'Acme', officer: 'R. Nair', email: 'help@example.com' }), 'Run by Acme. Write to R. Nair at help@example.com.');
  assert.equal(legalText(t, null), 'Run by [company name]. Write to [grievance officer] at [email address].');
});

test('no document uses an unknown placeholder', () => {
  const used = JSON.stringify(LEGAL_DOCS).match(/\{\{\w+\}\}/g) ?? [];
  assert.deepEqual(used.filter((p) => !['{{operator}}', '{{officer}}', '{{email}}'].includes(p)), []);
});
