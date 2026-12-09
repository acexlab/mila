import { Controller, Get, Header } from '@nestjs/common';
import { LEGAL_VERSIONS } from '@mila/shared';
import { PrismaService } from '../../infra/prisma.service';

@Controller('v1')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('catalog')
  @Header('Cache-Control', 'public, max-age=300')
  async catalog() {
    const [cities, prompts, interests] = await Promise.all([
      this.prisma.city.findMany({ where: { active: true }, orderBy: { id: 'asc' }, select: { id: true, name: true } }),
      this.prisma.promptCatalog.findMany({ where: { active: true }, orderBy: { id: 'asc' }, select: { id: true, text: true } }),
      this.prisma.interest.findMany({ orderBy: { id: 'asc' }, select: { id: true, slug: true, label: true } }),
    ]);
    return { cities, prompts, interests };
  }

  /** The app re-asks for consent when any version changes. */
  @Get('legal/current')
  async legal() {
    const docs = await this.prisma.legalDocument.findMany({ where: { current: true } });
    return {
      versions: LEGAL_VERSIONS,
      documents: docs.map((d) => ({ doc: d.doc, version: d.version, title: d.title, url: d.url })),
    };
  }
}
