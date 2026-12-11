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

describe('Pages & Content Management — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'PagesPass#2026!';
  const adminEmail = `pages-admin-${suffix}@skdgroup.test`;
  const editorEmail = `pages-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `pages-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';

  let adminToken = '';
  let editorToken = '';
  let viewerToken = '';

  let initialRevisionId = '';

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

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const admin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        fullName: 'E2E Pages Admin',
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
        fullName: 'E2E Pages Editor',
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
        fullName: 'E2E Pages Viewer',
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
    // Restore upcoming-projects to initial state if modified
    if (initialRevisionId && adminToken) {
      await request(app.getHttpServer())
        .post('/api/admin/pages/upcoming-projects/restore?site=skd-empire')
        .set('Cookie', [`skd_access_token=${adminToken}`])
        .send({ revisionId: initialRevisionId })
        .catch(() => undefined);
      await request(app.getHttpServer())
        .post('/api/admin/pages/upcoming-projects/publish?site=skd-empire')
        .set('Cookie', [`skd_access_token=${adminToken}`])
        .send({ changeSummary: 'E2E cleanup restore' })
        .catch(() => undefined);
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

  it('enforces controlled registry, RBAC, site isolation, and XSS/URL validation', async () => {
    await request(app.getHttpServer()).get('/api/admin/pages?site=skd-empire').expect(401);

    await request(app.getHttpServer())
      .get('/api/admin/pages?site=skd-india')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/admin/pages/nonexistent-page?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(404);

    await request(app.getHttpServer())
      .patch('/api/admin/pages/upcoming-projects/sections/header?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({ title: 'Blocked' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/admin/pages/home/sections/hero_intro?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ title: '<script>alert(1)</script>' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/admin/pages/home/sections/hero_intro?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ ctaHref: 'javascript:alert(1)' })
      .expect(400);
  });

  it('maintains draft/published separation, secure preview, immutable revisions, and restore', async () => {
    const revBefore = await request(app.getHttpServer())
      .get('/api/admin/pages/upcoming-projects/revisions?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    initialRevisionId = revBefore.body.revisions[0]?.id ?? '';

    const publicBefore = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/pages/upcoming-projects')
      .expect(200);
    const originalTitle = publicBefore.body.sections.header.title as string;

    // Editor saves draft change
    const draftTitle = `Draft Upcoming ${suffix}`;
    await request(app.getHttpServer())
      .patch('/api/admin/pages/upcoming-projects/sections/header?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ title: draftTitle })
      .expect(200);

    // Public endpoint MUST still serve original published title
    const publicDuringDraft = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/pages/upcoming-projects')
      .expect(200);
    expect(publicDuringDraft.body.sections.header.title).toBe(originalTitle);

    // Authenticated preview DOES show draft title
    const previewRes = await request(app.getHttpServer())
      .get('/api/admin/pages/upcoming-projects/preview?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(200);
    expect(previewRes.body.sections.header.title).toBe(draftTitle);

    // Editor cannot publish; Admin can publish
    await request(app.getHttpServer())
      .post('/api/admin/pages/upcoming-projects/publish?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ changeSummary: 'Blocked' })
      .expect(403);

    const pubRes = await request(app.getHttpServer())
      .post('/api/admin/pages/upcoming-projects/publish?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({ changeSummary: 'E2E publish test' })
      .expect(200);
    expect(pubRes.body.version).toBeGreaterThanOrEqual(2);

    // Public endpoint now serves updated published title
    const publicAfter = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/pages/upcoming-projects')
      .expect(200);
    expect(publicAfter.body.sections.header.title).toBe(draftTitle);

    // Restore previous revision into draft -> public remains on latest published until republished
    await request(app.getHttpServer())
      .post('/api/admin/pages/upcoming-projects/restore?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({ revisionId: initialRevisionId })
      .expect(200);

    const publicAfterRestoreDraft = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/pages/upcoming-projects')
      .expect(200);
    expect(publicAfterRestoreDraft.body.sections.header.title).toBe(draftTitle);
  });
});
