import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { PagesService } from '../modules/pages/pages.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const prisma = app.get(PrismaService);
    const pagesService = app.get(PagesService);

    const site = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-empire' },
    });

    const result = await pagesService.importInitialPages(site.id, { dryRun });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

void main();
