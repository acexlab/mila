/**
 * T01 dev seed: 200 fake users across the 4 cities + 2 demo logins.
 * Portraits are generated shapes (never real people) and go through the real photo pipeline.
 * Refuses to run in production.
 *
 *   pnpm --filter @mila/api seed:dev
 * Demo logins (console OTP, code printed in the API terminal):
 *   +91 99990 00001  Nikhil (man, looking for women)  — 30 people already liked him
 *   +91 99990 00002  Anjali (woman, looking for men)
 */
import '../src/config/load-env-file';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import sharp from 'sharp';
import { LEGAL_VERSIONS } from '@mila/shared';
import { AppModule } from '../src/app.module';
import { newId } from '../src/common/ids';
import { PhoneCryptoService } from '../src/infra/phone-crypto.service';
import { PrismaService } from '../src/infra/prisma.service';
import { StorageService } from '../src/infra/storage.service';
import { WorkersService } from '../src/modules/jobs/workers.service';
import { PhotoProcessor } from '../src/modules/photos/photo-processor';
import { seedBase } from './seed-data';

if (process.env.NODE_ENV === 'production') {
  console.error('seed:dev refuses to run in production');
  process.exit(1);
}

const WOMEN = ['Anjali', 'Divya', 'Meera', 'Lakshmi', 'Aparna', 'Nimisha', 'Gayathri', 'Sneha', 'Aishwarya', 'Keerthi', 'Riya', 'Fathima', 'Ann', 'Neha', 'Parvathy', 'Sruthi', 'Amala', 'Devika', 'Nithya', 'Asha'];
const MEN = ['Rahul', 'Arjun', 'Kiran', 'Nikhil', 'Vishnu', 'Akhil', 'Midhun', 'Jithin', 'Arun', 'Sreejith', 'Abhijith', 'Faisal', 'Jose', 'Rohan', 'Adarsh', 'Gokul', 'Sandeep', 'Anand', 'Hari', 'Nihal'];
const ANSWERS = [
  'Filter coffee, Fort Kochi walks, and a book I keep pretending to finish.', 'Old film songs nobody else remembers.',
  'Puttu is better at dinner than at breakfast.', 'You have a strong opinion on the best biryani in town.',
  'Thattukada hopping with friends till midnight.', 'You text back, even if it is just a meme.',
  'I ran a marathon, I can cook appam, I have never seen snow.', 'Got lost in Munnar and found the best chai of my life.',
  'Every Lijo Jose Pellissery film, frame by frame.', 'A Kochi Metro ride. Smooth, on time, slightly air-conditioned.',
  'Send me a song and tell me why it reminds you of me.', 'Kalaripayattu, badly.',
];
const PALETTES = [['#F6A93B', '#E9573F'], ['#3FB68B', '#163A33'], ['#2F80ED', '#0E2420'], ['#FFB65A', '#D8433A'], ['#7CF0B6', '#2C6B5C'], ['#C9CED3', '#5E6E68']];

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;
const pickN = <T>(a: readonly T[], n: number): T[] => [...a].sort(() => rand() - 0.5).slice(0, n);

/** Abstract generated portrait: gradient, soft head-and-shoulders shape, initial. */
function portraitSvg(initial: string, variant: number) {
  const [c1, c2] = PALETTES[variant % PALETTES.length]!;
  const skin = ['#8D5524', '#C68642', '#E0AC69', '#A0522D', '#6B4423'][variant % 5];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1125" viewBox="0 0 900 1125">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <rect width="900" height="1125" fill="url(#g)"/>
  <circle cx="450" cy="470" r="170" fill="${skin}" opacity="0.92"/>
  <path d="M150 1125 C 180 820, 720 820, 750 1125 Z" fill="${skin}" opacity="0.85"/>
  <text x="450" y="1060" font-family="Arial, sans-serif" font-size="90" font-weight="700" fill="#ffffff" fill-opacity="0.55" text-anchor="middle">${initial}</text>
</svg>`;
}

async function main() {
  WorkersService.disabled = true;
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const prisma = app.get(PrismaService);
  const phones = app.get(PhoneCryptoService);
  const storage = app.get(StorageService);
  const processor = app.get(PhotoProcessor);
  await seedBase(prisma);
  const cities = await prisma.city.findMany();
  const prompts = await prisma.promptCatalog.findMany();
  const interests = await prisma.interest.findMany();

  async function makeUser(i: number, phone: string, spec: { name: string; gender: 'man' | 'woman'; show: ('man' | 'woman')[]; age: number; city?: number }) {
    const phoneHash = phones.hash(phone);
    const existing = await prisma.user.findUnique({ where: { phoneHash } });
    if (existing) return existing.id;
    const id = newId();
    const { enc, version } = phones.encrypt(phone);
    const birthDate = new Date(Date.UTC(new Date().getUTCFullYear() - spec.age, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27)));
    const cityId = spec.city ?? pick(cities).id;
    await prisma.user.create({ data: { id, phoneHash, phoneEnc: enc, phoneKeyVersion: version, phoneVerifiedAt: new Date(), lastActiveAt: new Date(Date.now() - rand() * 6 * 86400_000) } });
    await prisma.ageVerification.create({ data: { id: newId(), userId: id, provider: 'mock', status: 'passed', birthDate, ageYears: spec.age, verifiedAt: new Date() } });
    await prisma.profile.create({ data: { userId: id, firstName: spec.name, birthDate, gender: spec.gender, intent: pick(['long_term', 'figuring_it_out', 'friendship_first'] as const), cityId } });
    const ps = pickN(prompts, 2);
    await prisma.profilePrompt.createMany({ data: ps.map((p, pos) => ({ userId: id, position: pos, promptId: p.id, answer: pick(ANSWERS) })) });
    await prisma.userInterest.createMany({ data: pickN(interests, 3 + Math.floor(rand() * 4)).map((x) => ({ userId: id, interestId: x.id })) });
    await prisma.preference.create({ data: { userId: id, showGenders: spec.show, ageMin: 18, ageMax: Math.min(99, spec.age + 12), intents: [], cityIds: [] } });
    for (const [doc, v] of Object.entries(LEGAL_VERSIONS)) await prisma.consent.create({ data: { id: newId(), userId: id, doc: doc as 'terms', version: v } });
    const nPhotos = 2 + Math.floor(rand() * 5);
    for (let p = 0; p < nPhotos; p++) {
      const photoId = newId();
      const key = `uploads/${id}/${photoId}`;
      const jpg = await sharp(Buffer.from(portraitSvg(spec.name[0]!, i + p))).jpeg({ quality: 85 }).toBuffer();
      await storage.put(key, jpg, 'image/jpeg');
      await prisma.profilePhoto.create({ data: { id: photoId, userId: id, position: p, originalKey: key, contentType: 'image/jpeg', uploadedAt: new Date() } });
      await processor.process(photoId); // real pipeline: EXIF strip, resize, blur, moderation, completion
    }
    return id;
  }

  const nikhil = await makeUser(0, '+919999000001', { name: 'Nikhil', gender: 'man', show: ['woman'], age: 27, city: cities.find((c) => c.name === 'Kochi')!.id });
  const anjali = await makeUser(1, '+919999000002', { name: 'Anjali', gender: 'woman', show: ['man'], age: 26, city: cities.find((c) => c.name === 'Kochi')!.id });
  const fakes: string[] = [];
  const total = Math.min(200, Math.max(2, Number(process.env.SEED_USERS) || 200));
  for (let i = 0; i < total; i++) {
    const woman = i % 2 === 0;
    const name = woman ? WOMEN[(i / 2) % WOMEN.length]! : MEN[((i - 1) / 2) % MEN.length]!;
    const phone = `+9199990${String(10000 + i).padStart(5, '0')}`;
    fakes.push(await makeUser(i + 2, phone, { name, gender: woman ? 'woman' : 'man', show: woman ? ['man'] : ['woman'], age: 21 + Math.floor(rand() * 14) }));
    if ((i + 1) % 25 === 0) console.warn(`  ${i + 1}/${total} users`);
  }
  // 30 women already liked Nikhil, so the demo gets matches quickly.
  const likers = fakes.filter((_, i) => i % 2 === 0).slice(0, 30);
  for (const actorId of likers) {
    await prisma.swipe.upsert({ where: { actorId_targetId: { actorId, targetId: nikhil } }, create: { id: newId(), actorId, targetId: nikhil, action: 'like' }, update: {} });
  }
  void anjali;
  console.warn(`dev seed done: 2 demo users (+919999000001, +919999000002) and ${total} fake users`);
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
