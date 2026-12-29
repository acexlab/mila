import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseLegalMarkdown } from '../src/legal-markdown';

const docs = Object.fromEntries(
  ['terms', 'privacy', 'guidelines'].map((d) => [d, parseLegalMarkdown(readFileSync(path.join(__dirname, `../../../docs/legal/${d}.md`), 'utf8'))]),
);
writeFileSync(
  path.join(__dirname, '../src/legal-texts.ts'),
  `// Made from docs/legal/*.md by \`pnpm --filter @mila/shared legal\`. Do not edit.\nimport type { LegalDoc, LegalDocument } from './legal';\n\nexport const LEGAL_DOCS: Record<LegalDoc, LegalDocument> = ${JSON.stringify(docs, null, 2)};\n`,
);
