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

describe('Auth & Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const testSuffix = Date.now();
  const superAdminEmail = `superadmin-${testSuffix}@skdgroup.test`;
  const editorEmail = `editor-${testSuffix}@skdgroup.test`;
  const disabledEmail = `disabled-${testSuffix}@skdgroup.test`;
  const testPassword = 'TestPassword#2026!';

  let superAdminId = '';
  let editorId = '';
  let disabledId = '';
  let skdEmpireId = '';
  let skdIndiaId = '';

  const createdProjectIds: string[] = [];
  const createdPageIds: string[] = [];
  const createdEnquiryIds: string[] = [];
  const createdMediaIds: string[] = [];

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

    const superAdmin = await prisma.adminUser.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        fullName: 'Test Super Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });
    superAdminId = superAdmin.id;

    const editor = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        passwordHash,
        fullName: 'Test Empire Editor',
        role: 'EDITOR',
        isActive: true,
        siteAccesses: {
          create: {
            siteId: skdEmpireId,
            role: 'EDITOR',
          },
        },
      },
    });
    editorId = editor.id;

    const disabled = await prisma.adminUser.create({
      data: {
        email: disabledEmail,
        passwordHash,
        fullName: 'Disabled Admin',
        role: 'ADMIN',
        isActive: false,
      },
    });
    disabledId = disabled.id;
  });

  afterAll(async () => {
    if (createdEnquiryIds.length > 0) {
      await prisma.enquiry.deleteMany({ where: { id: { in: createdEnquiryIds } } });
    }
    if (createdPageIds.length > 0) {
      await prisma.page.deleteMany({ where: { id: { in: createdPageIds } } });
    }
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
    if (createdMediaIds.length > 0) {
      await prisma.mediaAsset.deleteMany({ where: { id: { in: createdMediaIds } } });
    }

    const userIds = [superAdminId, editorId, disabledId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }

    await app.close();
  });

  it('rejects unauthenticated access to protected auth and dashboard endpoints', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/admin/sites').expect(401);
    await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-empire')
      .expect(401);
  });

  it('rejects invalid credentials and disabled admin accounts', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: superAdminEmail, password: 'WrongPassword123!' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: disabledEmail, password: testPassword })
      .expect(401);
  });

  it('logs in with Argon2id, sets HttpOnly cookies, rotates refresh tokens, rejects replay, and logs out', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: superAdminEmail, password: testPassword })
      .expect(200);

    expect(loginRes.body.user.email).toBe(superAdminEmail);
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    const loginCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const accessToken1 = extractCookieValue(loginCookies, 'skd_access_token');
    const refreshToken1 = extractCookieValue(loginCookies, 'skd_refresh_token');
    expect(accessToken1).toBeTruthy();
    expect(refreshToken1).toBeTruthy();

    // GET /api/auth/me with cookie
    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', [`skd_access_token=${accessToken1}`])
      .expect(200);
    expect(meRes.body.email).toBe(superAdminEmail);
    expect(meRes.body.sites.map((s: { key: string }) => s.key)).toEqual([
      'skd-empire',
      'skd-india',
    ]);

    // Refresh token rotation
    const refreshRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [`skd_refresh_token=${refreshToken1}`])
      .send({})
      .expect(200);

    const refreshCookies = refreshRes.headers['set-cookie'] as unknown as string[];
    const refreshToken2 = extractCookieValue(refreshCookies, 'skd_refresh_token');
    expect(refreshToken2).toBeTruthy();
    expect(refreshToken2).not.toBe(refreshToken1);

    // Replay of old refreshToken1 must fail AND revoke refreshToken2
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [`skd_refresh_token=${refreshToken1}`])
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [`skd_refresh_token=${refreshToken2}`])
      .send({})
      .expect(401);

    // Fresh login & logout revocation
    const loginRes2 = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: superAdminEmail, password: testPassword })
      .expect(200);
    const refreshToken3 = extractCookieValue(
      loginRes2.headers['set-cookie'] as unknown as string[],
      'skd_refresh_token',
    );

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', [`skd_refresh_token=${refreshToken3}`])
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [`skd_refresh_token=${refreshToken3}`])
      .send({})
      .expect(401);
  });

  it('enforces site-specific permissions for non-super-admin users', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: editorEmail, password: testPassword })
      .expect(200);

    const accessToken = extractCookieValue(
      loginRes.headers['set-cookie'] as unknown as string[],
      'skd_access_token',
    );

    const sitesRes = await request(app.getHttpServer())
      .get('/api/admin/sites')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);
    expect(sitesRes.body.sites).toHaveLength(1);
    expect(sitesRes.body.sites[0].key).toBe('skd-empire');

    await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-empire')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-india')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(403);
  });

  it('returns accurate site-scoped database counts and recent activity', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: superAdminEmail, password: testPassword })
      .expect(200);
    const accessToken = extractCookieValue(
      loginRes.headers['set-cookie'] as unknown as string[],
      'skd_access_token',
    );

    const baselineRes = await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-empire')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);
    const baseline = baselineRes.body.counts as {
      totalProjects: number;
      publishedProjects: number;
      draftProjects: number;
      newEnquiries: number;
      totalEnquiries: number;
      publishedPages: number;
      mediaAssets: number;
    };

    const publishedProject = await prisma.project.create({
      data: {
        slug: `dash-pub-${testSuffix}`,
        name: 'Published Test Project',
        category: 'RESIDENTIAL',
        lifecycleStatus: 'LAUNCHED',
        publishStatus: 'PUBLISHED',
        projectSites: { create: { siteId: skdEmpireId, isPrimary: true } },
      },
    });
    const draftProject = await prisma.project.create({
      data: {
        slug: `dash-draft-${testSuffix}`,
        name: 'Draft Test Project',
        category: 'COMMERCIAL',
        lifecycleStatus: 'UPCOMING',
        publishStatus: 'DRAFT',
        projectSites: { create: { siteId: skdEmpireId, isPrimary: true } },
      },
    });
    createdProjectIds.push(publishedProject.id, draftProject.id);

    const page = await prisma.page.create({
      data: {
        siteId: skdEmpireId,
        slug: `dash-page-${testSuffix}`,
        title: 'Dashboard Test Page',
        pageType: 'CUSTOM',
        publishStatus: 'PUBLISHED',
      },
    });
    createdPageIds.push(page.id);

    const media = await prisma.mediaAsset.create({
      data: {
        siteId: skdEmpireId,
        isShared: false,
        fileName: 'test.webp',
        mimeType: 'image/webp',
        mediaType: 'IMAGE',
        sizeBytes: 1024,
        storageKey: `test/dash-${testSuffix}.webp`,
        publicUrl: `/images/test-${testSuffix}.webp`,
      },
    });
    createdMediaIds.push(media.id);

    const enquiryNew = await prisma.enquiry.create({
      data: {
        siteId: skdEmpireId,
        fullName: 'Lead One',
        email: 'lead1@example.com',
        mobile: '+919999999991',
        consentAccepted: true,
        status: 'NEW',
      },
    });
    const enquiryContacted = await prisma.enquiry.create({
      data: {
        siteId: skdEmpireId,
        fullName: 'Lead Two',
        email: 'lead2@example.com',
        mobile: '+919999999992',
        consentAccepted: true,
        status: 'CONTACTED',
      },
    });
    createdEnquiryIds.push(enquiryNew.id, enquiryContacted.id);

    const auditEntry = await prisma.auditLog.create({
      data: {
        actorId: superAdminId,
        siteId: skdEmpireId,
        action: 'CREATE',
        entityType: 'Project',
        entityId: publishedProject.id,
      },
    });

    const overviewRes = await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-empire')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);

    expect(overviewRes.body.site.key).toBe('skd-empire');
    expect(overviewRes.body.counts).toEqual({
      totalProjects: baseline.totalProjects + 2,
      publishedProjects: baseline.publishedProjects + 1,
      draftProjects: baseline.draftProjects + 1,
      newEnquiries: baseline.newEnquiries + 1,
      totalEnquiries: baseline.totalEnquiries + 2,
      publishedPages: baseline.publishedPages + 1,
      mediaAssets: baseline.mediaAssets + 1,
    });

    // skd-india must remain isolated (0 for its own projects/enquiries/pages)
    const indiaOverviewRes = await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-india')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);
    expect(indiaOverviewRes.body.site.id).toBe(skdIndiaId);
    expect(indiaOverviewRes.body.counts.totalProjects).toBe(0);
    expect(indiaOverviewRes.body.counts.totalEnquiries).toBe(0);

    const activityRes = await request(app.getHttpServer())
      .get('/api/admin/dashboard/recent-activity?site=skd-empire&limit=10')
      .set('Cookie', [`skd_access_token=${accessToken}`])
      .expect(200);

    const foundAudit = activityRes.body.items.find(
      (item: { id: string }) => item.id === auditEntry.id,
    );
    expect(foundAudit).toBeDefined();
    expect(foundAudit.action).toBe('CREATE');
    expect(foundAudit.entityType).toBe('Project');
  });
});
