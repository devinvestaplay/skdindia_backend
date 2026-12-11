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

describe('SEO Management & Public SEO — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'SeoPass#2026!';
  const editorEmail = `seo-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `seo-viewer-${suffix}@skdgroup.test`;

  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';
  let publishedProjectId = '';
  let draftProjectId = '';
  const publishedSlug = `e2e-seo-pub-${suffix}`;
  const draftSlug = `e2e-seo-draft-${suffix}`;

  let editorToken = '';
  let viewerToken = '';

  const createdSeoIds: string[] = [];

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

    const pubProj = await prisma.project.create({
      data: {
        slug: publishedSlug,
        name: 'E2E SEO Published Tower',
        location: 'Noida',
        shortSummary: 'Published luxury tower',
        category: 'RESIDENTIAL',
        lifecycleStatus: 'LAUNCHED',
        publishStatus: 'PUBLISHED',
        projectSites: { create: { siteId: skdEmpireId, isPrimary: true } },
      },
    });
    publishedProjectId = pubProj.id;

    const draftProj = await prisma.project.create({
      data: {
        slug: draftSlug,
        name: 'E2E SEO Draft Tower',
        category: 'RESIDENTIAL',
        lifecycleStatus: 'UPCOMING',
        publishStatus: 'DRAFT',
        projectSites: { create: { siteId: skdEmpireId, isPrimary: true } },
      },
    });
    draftProjectId = draftProj.id;

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const editor = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        fullName: 'E2E SEO Editor',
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
        fullName: 'E2E SEO Viewer',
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

    editorToken = await loginAs(editorEmail);
    viewerToken = await loginAs(viewerEmail);
  });

  afterAll(async () => {
    if (createdSeoIds.length > 0) {
      await prisma.seoMeta.deleteMany({ where: { id: { in: createdSeoIds } } });
    }
    const projIds = [publishedProjectId, draftProjectId].filter(Boolean);
    if (projIds.length > 0) {
      await prisma.seoMeta.deleteMany({
        where: { siteId: skdEmpireId, entityType: 'PROJECT', entityId: { in: projIds } },
      });
      await prisma.projectSite.deleteMany({ where: { projectId: { in: projIds } } });
      await prisma.project.deleteMany({ where: { id: { in: projIds } } });
    }
    const userIds = [editorId, viewerId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.adminSiteAccess.deleteMany({ where: { adminUserId: { in: userIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it('enforces auth, RBAC, site isolation, and script/URL validation on SEO endpoints', async () => {
    await request(app.getHttpServer()).get('/api/admin/seo?site=skd-empire').expect(401);

    await request(app.getHttpServer())
      .get('/api/admin/seo?site=skd-india')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/admin/seo?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);

    await request(app.getHttpServer())
      .patch('/api/admin/seo/pages/upcoming-projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({ title: 'Blocked Viewer Update' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/admin/seo/pages/upcoming-projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ title: '<script>alert(1)</script>' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/admin/seo/global?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ title: 'Valid', canonicalUrl: 'not-a-url' })
      .expect(400);
  });

  it('updates Project SEO and exposes only published projects in public SEO endpoint', async () => {
    const pubUpdate = await request(app.getHttpServer())
      .patch(`/api/admin/seo/projects/${publishedProjectId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        title: `Custom Published SEO ${suffix}`,
        description: 'Custom meta description for published project.',
        ogTitle: 'OG Published Tower',
        twitterCard: 'summary_large_image',
      })
      .expect(200);
    expect(pubUpdate.body.seo.title).toBe(`Custom Published SEO ${suffix}`);
    if (pubUpdate.body.seo?.id) createdSeoIds.push(pubUpdate.body.seo.id);

    const draftUpdate = await request(app.getHttpServer())
      .patch(`/api/admin/seo/projects/${draftProjectId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        title: `Secret Draft SEO ${suffix}`,
        noIndex: false,
      })
      .expect(200);
    if (draftUpdate.body.seo?.id) createdSeoIds.push(draftUpdate.body.seo.id);

    const publicRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/seo')
      .expect(200);

    expect(publicRes.body.projects[publishedSlug]).toBeDefined();
    expect(publicRes.body.projects[publishedSlug].seo.title).toBe(
      `Custom Published SEO ${suffix}`,
    );
    expect(publicRes.body.projects[draftSlug]).toBeUndefined();

    // Audit log recorded
    const auditCount = await prisma.auditLog.count({
      where: {
        actorId: editorId,
        siteId: skdEmpireId,
        entityType: 'SeoMeta',
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(2);
  });
});
