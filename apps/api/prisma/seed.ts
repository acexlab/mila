import '../src/config/load-env-file';
import { PrismaClient } from '@prisma/client';
import { seedBase } from './seed-data';

const prisma = new PrismaClient();
seedBase(prisma)
  .then(() => console.warn('base seed done: region, 4 cities, 20 prompts, 30 interests, app_config, legal versions'))
  .finally(() => prisma.$disconnect());
