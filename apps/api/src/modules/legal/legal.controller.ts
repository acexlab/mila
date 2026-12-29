import { Controller, Get, Header, Inject, NotFoundException, Param } from '@nestjs/common';
import { LEGAL_DOCS, LEGAL_VERSIONS, type LegalDoc } from '@mila/shared';
import { ENV, legalContact, type Env } from '../../config/env';
import { deletionPage, legalPage } from './legal-pages';

/** S05: the texts are public, because both stores and people without an account need to read them. */
@Controller()
export class LegalController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  /** The app re-asks for consent when any version changes. */
  @Get('v1/legal/current')
  current() {
    const base = this.env.PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
    return {
      versions: LEGAL_VERSIONS,
      documents: (Object.keys(LEGAL_DOCS) as LegalDoc[]).map((doc) => ({ doc, version: LEGAL_DOCS[doc].version, title: LEGAL_DOCS[doc].title, url: `${base}/legal/${doc}` })),
      contact: legalContact(this.env),
      texts: LEGAL_DOCS,
    };
  }

  @Get('legal/delete-account')
  @Header('Content-Type', 'text/html; charset=utf-8')
  deletion() {
    return deletionPage(legalContact(this.env));
  }

  @Get('legal/:doc')
  @Header('Content-Type', 'text/html; charset=utf-8')
  page(@Param('doc') doc: string) {
    if (!Object.hasOwn(LEGAL_DOCS, doc)) throw new NotFoundException();
    return legalPage(LEGAL_DOCS[doc as LegalDoc], legalContact(this.env));
  }
}
