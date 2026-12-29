import type { LegalDocument } from './legal';

/** docs/legal/*.md → data. Supports `## ` headings, paragraphs and `- ` lists only, so nothing is shown raw by mistake. */
export function parseLegalMarkdown(md: string): LegalDocument {
  const m = /^---\ntitle: (.+)\nversion: (\d{4}-\d{2}-\d{2})\nstatus: (draft|final)\n---\n/.exec(md);
  if (!m) throw new Error('Start with title, version and status');
  const sections: LegalDocument['sections'] = [];
  const current = () => sections[sections.length - 1] ?? sections[sections.push({ heading: null, blocks: [] }) - 1]!;
  for (const raw of md.slice(m[0].length).split(/\n\s*\n/)) {
    const chunk = raw.trim();
    if (!chunk) continue;
    if (/^(#(?!# )|###|[|>*]|\d+\.)|\*\*|\]\(/m.test(chunk)) throw new Error(`Unsupported formatting: ${chunk.slice(0, 60)}`);
    const lines = chunk.split('\n').map((l) => l.trim());
    if (chunk.startsWith('## ')) {
      if (lines.length > 1) throw new Error(`Leave an empty line after: ${lines[0]}`);
      sections.push({ heading: chunk.slice(3), blocks: [] });
    } else if (chunk.startsWith('- ')) {
      const list: string[] = [];
      for (const l of lines) {
        if (l.startsWith('- ')) list.push(l.slice(2));
        else list[list.length - 1] += ` ${l}`;
      }
      current().blocks.push({ list });
    } else {
      current().blocks.push({ p: lines.join(' ') });
    }
  }
  return { title: m[1]!, version: m[2]!, draft: m[3] === 'draft', sections };
}
