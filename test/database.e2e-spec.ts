import 'dotenv/config';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { seedSites } from '../prisma/seed.js';

describe('Database Schema, Relationships & Seed Integrity (e2e)', () => {
  let prisma: PrismaService;

  const createdProjectIds: string[] = [];
  const createdPageIds: string[] = [];
  const createdEnquiryIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        PrismaModule,
      ],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    await prisma.onModuleInit();
  });

  afterAll(async () => {
    if (createdEnquiryIds.length > 0) {
      await prisma.enquiry.deleteMany({
        where: { id: { in: createdEnquiryIds } },
      });
    }
    if (createdPageIds.length > 0) {
      await prisma.page.deleteMany({
        where: { id: { in: createdPageIds } },
      });
    }
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }
    await prisma.onModuleDestroy();
  });

  it('connects to PostgreSQL and verifies database health', async () => {
    await expect(prisma.checkConnection()).resolves.toBe(true);
  });

  it('idempotently seeds only skd-empire and skd-india without fake data', async () => {
    await seedSites(prisma);
    await seedSites(prisma);

    const sites = await prisma.site.findMany({ orderBy: { key: 'asc' } });
    const keys = sites.map((site) => site.key);

    expect(keys).toEqual(['skd-empire', 'skd-india']);
    expect(keys).not.toContain('skd-propworld');
  });

  it('enforces unique site keys', async () => {
    await expect(
      prisma.site.create({
        data: {
          key: 'skd-empire',
          name: 'Duplicate SKD Empire',
        },
      }),
    ).rejects.toThrow();
  });

  it('enforces unique page slugs per site while allowing the same slug across different sites', async () => {
    const skdEmpire = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-empire' },
    });
    const skdIndia = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-india' },
    });

    const slug = `test-privacy-${Date.now()}`;

    const empirePage = await prisma.page.create({
      data: {
        siteId: skdEmpire.id,
        slug,
        title: 'Privacy Policy',
        pageType: 'PRIVACY_POLICY',
        publishStatus: 'DRAFT',
      },
    });
    createdPageIds.push(empirePage.id);

    const indiaPage = await prisma.page.create({
      data: {
        siteId: skdIndia.id,
        slug,
        title: 'Privacy Policy',
        pageType: 'PRIVACY_POLICY',
        publishStatus: 'DRAFT',
      },
    });
    createdPageIds.push(indiaPage.id);

    await expect(
      prisma.page.create({
        data: {
          siteId: skdEmpire.id,
          slug,
          title: 'Duplicate Privacy Policy',
          pageType: 'PRIVACY_POLICY',
        },
      }),
    ).rejects.toThrow();
  });

  it('supports project-to-site associations, structured sector details, and lifecycle/publish separation', async () => {
    const skdEmpire = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-empire' },
    });
    const skdIndia = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-india' },
    });

    const project = await prisma.project.create({
      data: {
        slug: `test-yeida-sector-18-${Date.now()}`,
        name: 'YEIDA Sector 18',
        category: 'PLOTTED_DEVELOPMENT',
        lifecycleStatus: 'OPEN_FOR_ENQUIRY',
        publishStatus: 'DRAFT',
        highlights: {
          create: [{ text: 'Test highlight', sortOrder: 1 }],
        },
        sectorDetail: {
          create: {
            eyebrow: 'Sector Overview',
            heading: 'YEIDA Sector 18',
            infoCards: {
              create: [{ label: 'Authority', value: 'YEIDA', sortOrder: 1 }],
            },
            keyHighlights: {
              create: [{ text: 'Sector highlight', sortOrder: 1 }],
            },
          },
        },
        projectSites: {
          create: [
            { siteId: skdEmpire.id, isPrimary: true, isFeatured: true, displayOrder: 1 },
            { siteId: skdIndia.id, isPrimary: false, isFeatured: false, displayOrder: 4 },
          ],
        },
      },
      include: {
        projectSites: true,
        highlights: true,
        sectorDetail: {
          include: {
            infoCards: true,
            keyHighlights: true,
          },
        },
      },
    });
    createdProjectIds.push(project.id);

    expect(project.lifecycleStatus).toBe('OPEN_FOR_ENQUIRY');
    expect(project.publishStatus).toBe('DRAFT');
    expect(project.projectSites).toHaveLength(2);
    expect(project.highlights).toHaveLength(1);
    expect(project.sectorDetail?.infoCards).toHaveLength(1);
    expect(project.sectorDetail?.keyHighlights).toHaveLength(1);
  });

  it('preserves historical enquiries if a linked project is deleted and restricts deleting a site with enquiries', async () => {
    const skdEmpire = await prisma.site.findUniqueOrThrow({
      where: { key: 'skd-empire' },
    });

    const tempProject = await prisma.project.create({
      data: {
        slug: `test-temp-project-${Date.now()}`,
        name: 'SKD Dholera Smart Enclave',
        category: 'TOWNSHIP',
        lifecycleStatus: 'LAUNCHED',
        publishStatus: 'DRAFT',
      },
    });

    const enquiry = await prisma.enquiry.create({
      data: {
        siteId: skdEmpire.id,
        projectId: tempProject.id,
        projectNameSnapshot: tempProject.name,
        projectSlugSnapshot: tempProject.slug,
        fullName: 'Test Lead',
        email: 'test-lead@example.com',
        mobile: '+919999999999',
        consentAccepted: true,
        source: 'WEB_MODAL',
        status: 'NEW',
      },
    });
    createdEnquiryIds.push(enquiry.id);

    await prisma.project.delete({ where: { id: tempProject.id } });

    const preservedEnquiry = await prisma.enquiry.findUniqueOrThrow({
      where: { id: enquiry.id },
    });
    expect(preservedEnquiry.projectId).toBeNull();
    expect(preservedEnquiry.projectNameSnapshot).toBe('SKD Dholera Smart Enclave');

    await expect(
      prisma.site.delete({ where: { id: skdEmpire.id } }),
    ).rejects.toThrow();
  });
});
