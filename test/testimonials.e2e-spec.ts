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

describe('Testimonials Management — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'TestPass#2026!';
  const adminEmail = `test-admin-${suffix}@skdgroup.test`;
  const editorEmail = `test-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `test-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';
  let projectId = '';

  let adminToken = '';
  let editorToken = '';
  let viewerToken = '';

  const createdTestimonialIds: string[] = [];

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

    const project = await prisma.project.create({
      data: {
        slug: `e2e-test-proj-${suffix}`,
        name: 'E2E Testimonial Project',
        category: 'RESIDENTIAL',
        lifecycleStatus: 'DELIVERED',
        publishStatus: 'PUBLISHED',
        projectSites: { create: { siteId: skdEmpireId, isPrimary: true } },
      },
    });
    projectId = project.id;

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const admin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        fullName: 'E2E Test Admin',
        passwordHash,
        role: 'ADMIN',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'ADMIN' } },
      },
    });
    adminId = admin.id;

    const editor = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        fullName: 'E2E Test Editor',
        passwordHash,
        role: 'EDITOR',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'EDITOR' } },
      },
    });
    editorId = editor.id;

    const viewer = await prisma.adminUser.create({
      data: {
        email: viewerEmail,
        fullName: 'E2E Test Viewer',
        passwordHash,
        role: 'VIEWER',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'VIEWER' } },
      },
    });
    viewerId = viewer.id;

    const loginAs = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: testPassword })
        .expect(200);
      return extractCookieValue(res.get('Set-Cookie'), 'skd_access_token') ?? '';
    };

    adminToken = await loginAs(adminEmail);
    editorToken = await loginAs(editorEmail);
    viewerToken = await loginAs(viewerEmail);
  });

  afterAll(async () => {
    if (createdTestimonialIds.length > 0) {
      await prisma.testimonial.deleteMany({
        where: { id: { in: createdTestimonialIds } },
      });
    }
    if (projectId) {
      await prisma.projectSite.deleteMany({ where: { projectId } });
      await prisma.project.delete({ where: { id: projectId } }).catch(() => undefined);
    }
    const userIds = [adminId, editorId, viewerId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.adminSiteAccess.deleteMany({ where: { adminUserId: { in: userIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it('validates YouTube URLs, enforces consent on publish, and respects RBAC & site isolation', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/testimonials?site=skd-empire')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/admin/testimonials?site=skd-india')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/admin/testimonials?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({
        customerName: 'Viewer Blocked',
        quote: 'Should not succeed for viewer.',
      })
      .expect(403);

    // Invalid YouTube URL rejected
    await request(app.getHttpServer())
      .post('/api/admin/testimonials?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        customerName: 'Bad Video URL',
        quote: 'Great experience with SKD Empire.',
        testimonialType: 'VIDEO',
        videoUrl: 'https://vimeo.com/123456',
      })
      .expect(400);

    // Create valid VIDEO testimonial in DRAFT without consent
    const createRes = await request(app.getHttpServer())
      .post('/api/admin/testimonials?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        customerName: `A. Verma ${suffix}`,
        designation: 'Homeowner',
        customerLocation: 'Noida',
        projectId,
        quote: 'Transparent documentation and timely possession.',
        testimonialType: 'VIDEO',
        videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
        isFeatured: true,
        consentGiven: false,
      })
      .expect(201);

    const id = createRes.body.id as string;
    createdTestimonialIds.push(id);
    expect(createRes.body.publishStatus).toBe('DRAFT');
    expect(createRes.body.youtubeVideoId).toBe('dQw4w9WgXcQ');
    expect(createRes.body.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    );

    // Cannot publish without consentGiven
    await request(app.getHttpServer())
      .post(`/api/admin/testimonials/${id}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(400);

    // Grant consent & publish
    await request(app.getHttpServer())
      .patch(`/api/admin/testimonials/${id}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ consentGiven: true, consentSource: 'Signed release' })
      .expect(200);

    const pubRes = await request(app.getHttpServer())
      .post(`/api/admin/testimonials/${id}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(201);
    expect(pubRes.body.publishStatus).toBe('PUBLISHED');

    // Public endpoint includes published item without exposing consent fields
    const publicRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/testimonials')
      .expect(200);
    const found = (publicRes.body.testimonials as Array<Record<string, unknown>>).find(
      (t) => t.id === id,
    );
    expect(found).toBeDefined();
    expect(found?.consentGiven).toBeUndefined();
    expect(found?.consentSource).toBeUndefined();

    // Editor cannot archive; Admin can archive -> disappears from public endpoint
    await request(app.getHttpServer())
      .post(`/api/admin/testimonials/${id}/archive?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/admin/testimonials/${id}/archive?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(201);

    const afterArchive = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/testimonials')
      .expect(200);
    const stillVisible = (
      afterArchive.body.testimonials as Array<Record<string, unknown>>
    ).find((t) => t.id === id);
    expect(stillVisible).toBeUndefined();
  });
});
