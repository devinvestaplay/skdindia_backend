import 'dotenv/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

function extractCookieValue(setCookieHeaders: string[] | undefined, name: string): string | undefined {
  if (!setCookieHeaders) return undefined;
  for (const header of setCookieHeaders) {
    const [pair] = header.split(';');
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    if (pair.slice(0, eqIndex).trim() === name) {
      return pair.slice(eqIndex + 1).trim();
    }
  }
  return undefined;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

describe('Media Library to Public Website Integration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'MediaPass#2026!';
  const adminEmail = `media-admin-${suffix}@skdgroup.test`;

  let adminId = '';
  let skdEmpireId = '';
  let adminToken = '';

  const createdProjectIds: string[] = [];
  const createdMediaIds: string[] = [];
  const createdEnquiryIds: string[] = [];
  let prevUpcomingSeo: {
    id: string;
    ogImageMediaId: string | null;
    ogImageUrl: string | null;
  } | null = null;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    prisma = moduleRef.get(PrismaService);
    const skdEmpire = await prisma.site.findUniqueOrThrow({ where: { key: 'skd-empire' } });
    skdEmpireId = skdEmpire.id;

    prevUpcomingSeo = await prisma.seoMeta.findFirst({
      where: { siteId: skdEmpireId, entityType: 'PAGE', pageKey: 'upcoming-projects' },
      select: { id: true, ogImageMediaId: true, ogImageUrl: true },
    });

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        fullName: 'E2E Media Admin',
        passwordHash,
        role: 'ADMIN',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'ADMIN' } },
      },
    });
    adminId = admin.id;

    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: adminEmail, password: testPassword })
      .expect(200);
    adminToken = extractCookieValue(loginRes.get('Set-Cookie'), 'skd_access_token') ?? '';
  });

  afterAll(async () => {
    if (prevUpcomingSeo) {
      await prisma.seoMeta.update({
        where: { id: prevUpcomingSeo.id },
        data: {
          ogImageMediaId: prevUpcomingSeo.ogImageMediaId,
          ogImageUrl: prevUpcomingSeo.ogImageUrl,
        },
      });
    } else {
      await prisma.seoMeta.deleteMany({
        where: { siteId: skdEmpireId, entityType: 'PAGE', pageKey: 'upcoming-projects' },
      });
    }

    if (createdEnquiryIds.length > 0) {
      await prisma.enquiryStatusHistory.deleteMany({
        where: { enquiryId: { in: createdEnquiryIds } },
      });
      await prisma.enquiry.deleteMany({ where: { id: { in: createdEnquiryIds } } });
    }

    if (createdProjectIds.length > 0) {
      await prisma.contentRevision.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.projectDocument.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.projectGalleryItem.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.projectSite.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }

    for (const mediaId of createdMediaIds) {
      await request(app.getHttpServer())
        .delete(`/api/admin/media/${mediaId}?site=skd-empire`)
        .set('Cookie', [`skd_access_token=${adminToken}`])
        .catch(() => undefined);
    }

    if (adminId) {
      await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
      await prisma.refreshToken.deleteMany({ where: { userId: adminId } });
      await prisma.adminSiteAccess.deleteMany({ where: { adminUserId: adminId } });
      await prisma.adminUser.delete({ where: { id: adminId } }).catch(() => undefined);
    }
    await app.close();
  });

  it('supports upload -> project cover, ordered gallery, brochure, SEO OG, multi-project reuse, in-use delete block, and unused delete', async () => {
    // 1. Upload cover image, gallery images, PDF brochure, OG image, and unused image
    const uploadAsset = async (
      name: string,
      buf: Buffer,
      contentType: string,
    ) => {
      const res = await request(app.getHttpServer())
        .post('/api/admin/media/upload?site=skd-empire')
        .set('Cookie', [`skd_access_token=${adminToken}`])
        .attach('file', buf, { filename: name, contentType })
        .expect(201);
      createdMediaIds.push(res.body.id as string);
      return res.body as { id: string; storageKey: string; previewUrl: string };
    };

    const coverImg = await uploadAsset('cover.png', TINY_PNG, 'image/png');
    const gal1 = await uploadAsset('gal-1.png', TINY_PNG, 'image/png');
    const gal2 = await uploadAsset('gal-2.png', TINY_PNG, 'image/png');
    const brochurePdf = await uploadAsset('brochure.pdf', TINY_PDF, 'application/pdf');
    const ogImg = await uploadAsset('og-banner.png', TINY_PNG, 'image/png');
    const unusedImg = await uploadAsset('unused.png', TINY_PNG, 'image/png');

    // 2. Create two projects and assign media
    const slugA = `e2e-media-a-${suffix}`;
    const slugB = `e2e-media-b-${suffix}`;

    const projARes = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        name: 'Media Project A',
        slug: slugA,
        category: 'RESIDENTIAL',
        lifecycleStatus: 'LAUNCHED',
        description: 'Project A description',
        coverMediaId: coverImg.id,
      })
      .expect(201);
    const projAId = projARes.body.id as string;
    createdProjectIds.push(projAId);

    const projBRes = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        name: 'Media Project B',
        slug: slugB,
        category: 'RESIDENTIAL',
        lifecycleStatus: 'UPCOMING',
        description: 'Project B description',
        coverMediaId: coverImg.id, // Reuse same cover image across two projects
      })
      .expect(201);
    const projBId = projBRes.body.id as string;
    createdProjectIds.push(projBId);

    // Assign ordered gallery items to Project A
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projAId}/gallery?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        coverMediaId: coverImg.id,
        galleryItems: [
          { mediaId: gal2.id, caption: 'First view', sortOrder: 0 },
          { mediaId: gal1.id, caption: 'Second view', sortOrder: 1 },
        ],
      })
      .expect(200);

    // Assign PDF brochure to Project A
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projAId}/documents?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        documents: [
          {
            title: 'Project A Master Brochure',
            downloadLabel: 'Download PDF',
            mediaId: brochurePdf.id,
            documentUrl: brochurePdf.previewUrl,
            isVisible: true,
            sortOrder: 0,
          },
        ],
      })
      .expect(200);

    // Publish Project A
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${projAId}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);

    // Verify public Project A exposes cover, ordered gallery, and brochure
    const publicProjRes = await request(app.getHttpServer())
      .get(`/api/public/sites/skd-empire/projects/${slugA}`)
      .expect(200);

    expect(publicProjRes.body.project.coverImage).toContain(coverImg.storageKey);
    expect(publicProjRes.body.project.gallery).toHaveLength(2);
    expect(publicProjRes.body.project.gallery[0].caption).toBe('First view');
    expect(publicProjRes.body.project.gallery[1].caption).toBe('Second view');
    expect(publicProjRes.body.project.documents).toHaveLength(1);
    expect(publicProjRes.body.project.documents[0].title).toBe('Project A Master Brochure');

    // Verify enquiry-gated brochure submission works
    const enqRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Media Brochure Lead',
        email: `media-lead-${suffix}@example.com`,
        mobile: '9876543210',
        projectSlug: slugA,
        source: 'BROCHURE_DOWNLOAD',
        brochureTitle: 'Project A Master Brochure',
        consent: true,
      })
      .expect(201);
    createdEnquiryIds.push(enqRes.body.id as string);

    // 3. Assign OG image in SEO -> verify in public SEO endpoint
    await request(app.getHttpServer())
      .patch('/api/admin/seo/pages/upcoming-projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        title: 'Upcoming Projects',
        ogImageMediaId: ogImg.id,
      })
      .expect(200);

    const publicSeoRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/seo')
      .expect(200);
    expect(publicSeoRes.body.pages['upcoming-projects'].ogImageUrl).toContain(
      ogImg.storageKey,
    );

    // 4. Verify reused cover image shows 2 project references
    const usageRes = await request(app.getHttpServer())
      .get(`/api/admin/media/${coverImg.id}/usage?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(usageRes.body.usageCount).toBe(2);
    expect(usageRes.body.canDelete).toBe(false);

    // 5. Attempt to delete in-use image -> blocked with 409
    await request(app.getHttpServer())
      .delete(`/api/admin/media/${coverImg.id}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(409);

    // 6. Delete unused image -> 200, DB record & disk file removed
    const unusedDiskPath = join(process.cwd(), 'uploads', unusedImg.storageKey);
    expect(existsSync(unusedDiskPath)).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/admin/media/${unusedImg.id}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);

    expect(existsSync(unusedDiskPath)).toBe(false);
    const dbRow = await prisma.mediaAsset.findUnique({ where: { id: unusedImg.id } });
    expect(dbRow).toBeNull();

    // 7. Security: reject spoofed MIME signature and malicious SVG script uploads
    await request(app.getHttpServer())
      .post('/api/admin/media/upload?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .attach('file', Buffer.from('not-a-real-png'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/admin/media/upload?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .attach(
        'file',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        { filename: 'xss.svg', contentType: 'image/svg+xml' },
      )
      .expect(400);
  });
});
