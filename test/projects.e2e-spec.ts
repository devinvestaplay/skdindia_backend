import 'dotenv/config';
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

describe('Projects Management — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'ProjectTestPass#2026!';
  const adminEmail = `proj-admin-${suffix}@skdgroup.test`;
  const editorEmail = `proj-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `proj-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';
  let skdIndiaId = '';

  let adminToken = '';
  let editorToken = '';
  let viewerToken = '';

  const createdProjectIds: string[] = [];
  const createdMediaIds: string[] = [];
  const createdEnquiryIds: string[] = [];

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
    const skdIndia = await prisma.site.findUniqueOrThrow({ where: { key: 'skd-india' } });
    skdEmpireId = skdEmpire.id;
    skdIndiaId = skdIndia.id;

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const admin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Project Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });
    adminId = admin.id;

    const editor = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        passwordHash,
        fullName: 'Project Editor',
        role: 'EDITOR',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'EDITOR' } },
      },
    });
    editorId = editor.id;

    const viewer = await prisma.adminUser.create({
      data: {
        email: viewerEmail,
        passwordHash,
        fullName: 'Project Viewer',
        role: 'VIEWER',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'VIEWER' } },
      },
    });
    viewerId = viewer.id;

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: testPassword })
        .expect(200);
      return extractCookieValue(
        res.headers['set-cookie'] as unknown as string[],
        'skd_access_token',
      ) as string;
    };

    adminToken = await login(adminEmail);
    editorToken = await login(editorEmail);
    viewerToken = await login(viewerEmail);
  });

  afterAll(async () => {
    if (createdEnquiryIds.length > 0) {
      await prisma.enquiry.deleteMany({ where: { id: { in: createdEnquiryIds } } });
    }
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
    if (createdMediaIds.length > 0) {
      await prisma.mediaAsset.deleteMany({ where: { id: { in: createdMediaIds } } });
    }
    const userIds = [adminId, editorId, viewerId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it('rejects skd-india scope and enforces role permissions', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/projects?site=skd-india')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({
        slug: `viewer-blocked-${suffix}`,
        name: 'Viewer Blocked',
        category: 'RESIDENTIAL',
      })
      .expect(403);
  });

  it('validates DTOs and rejects cross-site or non-existent media associations', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        slug: 'Invalid Slug!',
        name: 'Bad Project',
        category: 'RESIDENTIAL',
      })
      .expect(400);

    const indiaOnlyMedia = await prisma.mediaAsset.create({
      data: {
        siteId: skdIndiaId,
        isShared: false,
        fileName: 'india-only.webp',
        mimeType: 'image/webp',
        mediaType: 'IMAGE',
        sizeBytes: 512,
        storageKey: `india-only-${suffix}.webp`,
        publicUrl: `/images/india-only-${suffix}.webp`,
      },
    });
    createdMediaIds.push(indiaOnlyMedia.id);

    await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        slug: `cross-media-${suffix}`,
        name: 'Cross Media Test',
        category: 'RESIDENTIAL',
        coverMediaId: indiaOnlyMedia.id,
      })
      .expect(400);
  });

  it('supports create, highlights, sector details, gallery, draft/publish separation, and archive', async () => {
    const empireMedia = await prisma.mediaAsset.create({
      data: {
        siteId: skdEmpireId,
        isShared: false,
        fileName: 'yeida-18.webp',
        mimeType: 'image/webp',
        mediaType: 'IMAGE',
        sizeBytes: 2048,
        storageKey: `yeida-18-${suffix}.webp`,
        publicUrl: `/images/yeida-18-${suffix}.webp`,
      },
    });
    createdMediaIds.push(empireMedia.id);

    // 1. Editor creates draft project
    const createRes = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        slug: `yeida-sector-18-${suffix}`,
        name: 'YEIDA Sector 18',
        location: 'Yamuna Expressway',
        category: 'PLOTTED_DEVELOPMENT',
        lifecycleStatus: 'OPEN_FOR_ENQUIRY',
      })
      .expect(201);

    const projectId = createRes.body.id as string;
    createdProjectIds.push(projectId);
    expect(createRes.body.publishStatus).toBe('DRAFT');

    // Editor cannot publish
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    // 2. Editor updates highlights, sector details, and gallery
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projectId}/highlights?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        highlights: [{ text: 'Near Jewar Airport', sortOrder: 0 }],
      })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projectId}/sector-details?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        eyebrow: 'YEIDA Sector',
        heading: 'Sector 18 Overview',
        infoCards: [{ label: 'Authority', value: 'YEIDA', sortOrder: 0 }],
        keyHighlights: [{ text: 'Residential plots', sortOrder: 0 }],
      })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projectId}/gallery?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        coverMediaId: empireMedia.id,
        galleryItems: [{ mediaId: empireMedia.id, altText: 'Sector 18', sortOrder: 0 }],
      })
      .expect(200);

    // Before publish, published snapshot is null
    const beforePubRes = await request(app.getHttpServer())
      .get(`/api/admin/projects/${projectId}/published?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);
    expect(beforePubRes.body.published).toBeNull();

    // 3. Admin publishes project
    const pubRes = await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(pubRes.body.publishStatus).toBe('PUBLISHED');

    // 4. Editor saves a draft edit — published snapshot MUST remain unchanged!
    await request(app.getHttpServer())
      .patch(`/api/admin/projects/${projectId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ name: 'YEIDA Sector 18 (Unpublished Draft)' })
      .expect(200);

    const previewRes = await request(app.getHttpServer())
      .get(`/api/admin/projects/${projectId}/preview?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);
    expect(previewRes.body.project.name).toBe('YEIDA Sector 18 (Unpublished Draft)');

    const afterDraftPublishedRes = await request(app.getHttpServer())
      .get(`/api/admin/projects/${projectId}/published?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);
    expect(afterDraftPublishedRes.body.published.name).toBe('YEIDA Sector 18');

    // 5. Preserve historical enquiry on archive
    const enquiry = await prisma.enquiry.create({
      data: {
        siteId: skdEmpireId,
        projectId,
        projectNameSnapshot: 'YEIDA Sector 18',
        fullName: 'Archive Test Lead',
        email: 'archive-lead@example.com',
        mobile: '+919888888888',
        consentAccepted: true,
      },
    });
    createdEnquiryIds.push(enquiry.id);

    const archiveRes = await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/archive?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(archiveRes.body.publishStatus).toBe('ARCHIVED');

    const preservedEnquiry = await prisma.enquiry.findUniqueOrThrow({
      where: { id: enquiry.id },
    });
    expect(preservedEnquiry.projectId).toBe(projectId);

    const audits = await prisma.auditLog.findMany({
      where: { siteId: skdEmpireId, entityId: projectId },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE']),
    );
  });
});
