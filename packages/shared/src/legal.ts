import { LEGAL_DOCS } from './legal-texts';

export type LegalDoc = 'terms' | 'privacy' | 'guidelines';
export type LegalBlock = { p: string } | { list: string[] };
export interface LegalDocument {
  title: string;
  version: string;
  /** Not yet approved by a lawyer. The API refuses to start in production while any text is a draft. */
  draft: boolean;
  sections: { heading: string | null; blocks: LegalBlock[] }[];
}
export interface LegalContact {
  operator: string;
  officer: string;
  email: string;
}

export const LEGAL_VERSIONS: Record<LegalDoc, string> = {
  terms: LEGAL_DOCS.terms.version,
  privacy: LEGAL_DOCS.privacy.version,
  guidelines: LEGAL_DOCS.guidelines.version,
};

const MISSING: LegalContact = { operator: '[company name]', officer: '[grievance officer]', email: '[email address]' };
export const legalText = (s: string, contact: LegalContact | null): string =>
  s.replace(/\{\{(operator|officer|email)\}\}/g, (_, k: keyof LegalContact) => (contact ?? MISSING)[k]);
