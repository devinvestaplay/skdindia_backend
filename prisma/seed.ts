import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

export interface SiteSeedInput {
  key: string;
  name: string;
  isActive: boolean;
}

export const SITE_SEEDS: readonly SiteSeedInput[] = [
  {
    key: 'skd-empire',
    name: 'SKD Empire',
    isActive: true,
  },
  {
    key: 'skd-india',
    name: 'SKD India',
    isActive: true,
  },
];

/**
 * Idempotently seeds the two authorized SKD Group sites (`skd-empire` and `skd-india`).
 * Does not create fake projects, enquiries, testimonials, or hardcoded admin accounts.
 */
export async function seedSites(prisma: PrismaClient): Promise<void> {
  for (const site of SITE_SEEDS) {
    await prisma.site.upsert({
      where: { key: site.key },
      update: {
        name: site.name,
        isActive: site.isActive,
      },
      create: {
        key: site.key,
        name: site.name,
        isActive: site.isActive,
      },
    });
  }
}

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not defined');
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    await seedSites(prisma);
    const sites = await prisma.site.findMany({
      orderBy: { key: 'asc' },
      select: { id: true, key: true, name: true, isActive: true },
    });
    console.log('Seeded sites:', JSON.stringify(sites));
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}
