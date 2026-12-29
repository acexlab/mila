/**
 * T01 dev seed: 200 fake users across the 4 cities + 2 demo logins.
 * Portraits are drawn (see portraits.ts) and go through the real photo pipeline.
 * Refuses to run in production.
 *
 *   pnpm --filter @mila/api seed:dev
 * Demo logins (console OTP, code printed in the API terminal):
 *   +91 99990 00001  Nikhil (man, looking for women)  — 30 people already liked him
 *   +91 99990 00002  Anjali (woman, looking for men)
 */
import '../src/config/load-env-file';
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import sharp from 'sharp';
import { RELIGION_CONSENT_VERSION, RELIGION_IDS, LEGAL_VERSIONS, questionsFor } from '@mila/shared';
import { AppModule } from '../src/app.module';
import { newId } from '../src/common/ids';
import { PhoneCryptoService } from '../src/infra/phone-crypto.service';
import { PrismaService } from '../src/infra/prisma.service';
import { StorageService } from '../src/infra/storage.service';
import { WorkersService } from '../src/modules/jobs/workers.service';
import { PhotoProcessor } from '../src/modules/photos/photo-processor';
import { portraitSvg } from './portraits';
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

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;
const pickN = <T>(a: readonly T[], n: number): T[] => [...a].sort(() => rand() - 0.5).slice(0, n);

/** Optional stock photos (SEED_PHOTOS_DIR/<name>.jpg) for the first person of each name; everyone else gets drawn portraits. */
const PHOTOS_DIR = process.env.SEED_PHOTOS_DIR;
const usedPhotos = new Set<string>();

async function portrait(person: number, photo: number, name: string, woman: boolean): Promise<Buffer> {
  const file = PHOTOS_DIR && photo === 0 && person > 1 ? join(PHOTOS_DIR, `${name.toLowerCase()}.jpg`) : null;
  if (file && !usedPhotos.has(file) && existsSync(file)) {
    usedPhotos.add(file);
    return sharp(file).resize(900, 1200, { fit: 'cover', kernel: 'lanczos3' }).sharpen({ sigma: 1.1 }).jpeg({ quality: 88 }).toBuffer();
  }
  return sharp(Buffer.from(portraitSvg(person, photo, woman))).jpeg({ quality: 85 }).toBuffer();
}

/** Answers like a real sign-up would give, from their own random stream so the rest of the seed stays the same. */
function answersFor(person: number, intent: string, interestSlugs: string[]) {
  let s = person * 7919 + 17;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const rows = questionsFor({ intent, interestSlugs }).map((q) => ({
    questionId: q.id, priority: false,
    optionIds: [...q.options].map((o) => ({ id: o.id, k: r() })).sort((a, b) => a.k - b.k).slice(0, q.max).map((o) => o.id),
  }));
  for (let i = 0; i < 3; i++) rows[Math.floor(r() * rows.length)]!.priority = true;
  return rows;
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

  async function makeUser(i: number, phone: string, spec: { name: string; gender: 'man' | 'woman'; show: ('man' | 'woman' | 'non_binary')[]; age: number; city?: number }) {
    const phoneHash = phones.hash(phone);
    const existing = await prisma.user.findUnique({ where: { phoneHash } });
    if (existing) {
      // People seeded before the questions existed get answers too.
      if (!(await prisma.matchAnswer.count({ where: { userId: existing.id } }))) {
        const [p, ints] = await Promise.all([prisma.profile.findUnique({ where: { userId: existing.id } }), prisma.userInterest.findMany({ where: { userId: existing.id }, include: { interest: true } })]);
        await prisma.matchAnswer.createMany({ data: answersFor(i, p?.intent ?? 'long_term', ints.map((x) => x.interest.slug)).map((a) => ({ ...a, userId: existing.id })) });
      }
      return existing.id;
    }
    const id = newId();
    const { enc, version } = phones.encrypt(phone);
    const birthDate = new Date(Date.UTC(new Date().getUTCFullYear() - spec.age, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27)));
    const cityId = spec.city ?? pick(cities).id;
    await prisma.user.create({ data: { id, phoneHash, phoneEnc: enc, phoneKeyVersion: version, phoneVerifiedAt: new Date(), lastActiveAt: new Date(Date.now() - rand() * 6 * 86400_000) } });
    await prisma.ageVerification.create({ data: { id: newId(), userId: id, provider: 'mock', status: 'passed', birthDate, ageYears: spec.age, verifiedAt: new Date() } });
    const intent = pick(['long_term', 'figuring_it_out', 'friendship_first'] as const);
    await prisma.profile.create({ data: { userId: id, firstName: spec.name, birthDate, gender: spec.gender, intent, cityId } });
    const ps = pickN(prompts, 2);
    await prisma.profilePrompt.createMany({ data: ps.map((p, pos) => ({ userId: id, position: pos, promptId: p.id, answer: pick(ANSWERS) })) });
    const into = pickN(interests, 3 + Math.floor(rand() * 4));
    await prisma.userInterest.createMany({ data: into.map((x) => ({ userId: id, interestId: x.id })) });
    await prisma.matchAnswer.createMany({ data: answersFor(i, intent, into.map((x) => x.slug)).map((a) => ({ ...a, userId: id })) });
    await prisma.preference.create({ data: { userId: id, showGenders: spec.show, ageMin: 18, ageMax: 99, intents: [], cityIds: [] } });
    for (const [doc, v] of Object.entries(LEGAL_VERSIONS)) await prisma.consent.create({ data: { id: newId(), userId: id, doc: doc as 'terms', version: v } });
    const nPhotos = 2 + Math.floor(rand() * 3);
    for (let p = 0; p < nPhotos; p++) {
      const photoId = newId();
      const key = `uploads/${id}/${photoId}`;
      const jpg = await portrait(i, p, spec.name, spec.gender === 'woman');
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
    fakes.push(await makeUser(i + 2, phone, { name, gender: woman ? 'woman' : 'man', show: i % 6 >= 4 ? ['man', 'woman', 'non_binary'] : woman ? ['man'] : ['woman'], age: 21 + Math.floor(rand() * 14) }));
    if ((i + 1) % 25 === 0) console.warn(`  ${i + 1}/${total} users`);
  }
  // Test reviews are on, so testers can try the photo check. Two in three fake people carry the badge, to show both.
  if (process.env.TEST_SELFIE_REVIEW === 'true') {
    await prisma.appConfig.update({ where: { key: 'photo_check_enabled' }, data: { value: true } });
    await prisma.profilePhoto.updateMany({ where: { userId: { in: fakes.filter((_, i) => i % 3 !== 2) }, state: 'approved' }, data: { verifiedAt: new Date() } });
  }
  // 30 women already liked Nikhil, so the demo gets matches quickly.
  const likers = fakes.filter((_, i) => i % 2 === 0).slice(0, 30);
  for (const actorId of likers) {
    await prisma.swipe.upsert({ where: { actorId_targetId: { actorId, targetId: nikhil } }, create: { id: newId(), actorId, targetId: nikhil, action: 'like' }, update: {} });
  }
  // Testers can compare the plans: Nikhil has Super Premium, Anjali has Premium, everyone else is on Free.
  const year = new Date(Date.now() + 365 * 86400_000);
  for (const [userId, superEndsAt] of [[nikhil, year], [anjali, null]] as const) {
    await prisma.membership.upsert({ where: { userId }, create: { userId, endsAt: year, superEndsAt }, update: {} });
  }
  // So the religion filter has something to find. One in five gave no answer.
  await prisma.religionAnswer.createMany({
    data: fakes.filter((_, i) => i % 5 !== 4).map((userId, i) => ({ userId, religion: RELIGION_IDS[[0, 2, 1, 7][i % 4]!]!, consentVersion: RELIGION_CONSENT_VERSION })), skipDuplicates: true,
  });
  console.warn(`dev seed done: 2 demo users (+919999000001, +919999000002) and ${total} fake users`);
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
