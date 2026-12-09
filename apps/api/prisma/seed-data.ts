import { APP_CONFIG_DEFAULTS, LEGAL_VERSIONS } from '@mila/shared';
import type { PrismaClient } from '@prisma/client';

export const CITIES = ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'];
export const PROMPTS = [
  'A perfect Sunday', 'I get way too excited about', 'My most unpopular opinion', 'We will get along if', 'Typical Sunday',
  'Green flag', 'Two truths and a lie', 'Best travel story', 'I geek out on', 'Dating me is like', 'The way to win me over',
  'Currently learning', 'My comfort food', 'A song I have on repeat', 'Best thattukada in town', 'My simple pleasures',
  'I will never shut up about', 'The last thing that made me laugh', 'Ideal first date', 'Something I want to try this year',
];
export const INTERESTS: [string, string][] = [
  ['music', 'Music'], ['trekking', 'Trekking'], ['cinema', 'Cinema'], ['cooking', 'Cooking'], ['football', 'Football'],
  ['street-food', 'Street food'], ['travel', 'Travel'], ['photography', 'Photography'], ['poetry', 'Poetry'],
  ['carnatic-music', 'Carnatic music'], ['dance', 'Dance'], ['board-games', 'Board games'], ['cricket', 'Cricket'],
  ['reading', 'Reading'], ['yoga', 'Yoga'], ['gym', 'Gym'], ['cycling', 'Cycling'], ['beaches', 'Beaches'], ['coffee', 'Coffee'],
  ['tea', 'Chai'], ['art', 'Art'], ['theatre', 'Theatre'], ['kathakali', 'Kathakali'], ['gaming', 'Gaming'], ['tech', 'Tech'],
  ['startups', 'Startups'], ['volunteering', 'Volunteering'], ['pets', 'Pets'], ['gardening', 'Gardening'], ['kalaripayattu', 'Kalaripayattu'],
];

/** Reference data every environment needs. Idempotent. */
export async function seedBase(prisma: PrismaClient) {
  const region = await prisma.launchRegion.upsert({ where: { name: 'Kerala' }, create: { name: 'Kerala' }, update: {} });
  for (const name of CITIES) {
    await prisma.city.upsert({ where: { name }, create: { name, state: 'Kerala', launchRegionId: region.id }, update: {} });
  }
  for (const text of PROMPTS) await prisma.promptCatalog.upsert({ where: { text }, create: { text }, update: {} });
  for (const [slug, label] of INTERESTS) await prisma.interest.upsert({ where: { slug }, create: { slug, label }, update: {} });
  for (const [key, value] of Object.entries(APP_CONFIG_DEFAULTS)) {
    await prisma.appConfig.upsert({ where: { key }, create: { key, value }, update: {} });
  }
  const titles = { terms: 'Terms of Service', privacy: 'Privacy Notice', guidelines: 'Community Guidelines' } as const;
  for (const [doc, version] of Object.entries(LEGAL_VERSIONS) as [keyof typeof LEGAL_VERSIONS, string][]) {
    await prisma.legalDocument.updateMany({ where: { doc, current: true, NOT: { version } }, data: { current: false } });
    await prisma.legalDocument.upsert({
      where: { doc_version: { doc, version } },
      create: { doc, version, title: titles[doc], url: `https://mila.app/legal/${doc}/${version}`, current: true },
      update: { current: true },
    });
  }
  return region;
}
