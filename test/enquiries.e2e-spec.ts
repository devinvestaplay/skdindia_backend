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

describe('Enquiries & Lead Management — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'EnquiryPass#2026!';
  const adminEmail = `enq-admin-${suffix}@skdgroup.test`;
  const editorEmail = `enq-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `enq-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';
  let testProjectId = '';
  const testProjectSlug = `e2e-enquiry-project-${suffix}`;

  let adminToken = '';
  let editorToken = '';
  let viewerToken = '';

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
    skdEmpireId = skdEmpire.id;

    const project = await prisma.project.create({
      data: {
        slug: testProjectSlug,
        name: 'E2E Enquiry Tower',
        category: 'RESIDENTIAL',
        lifecycleStatus: 'LAUNCHED',
        publishStatus: 'PUBLISHED',
        projectSites: {
          create: {
            siteId: skdEmpireId,
            isPrimary: true,
          },
        },
      },
    });
    testProjectId = project.id;

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const adminUser = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        fullName: 'E2E Enquiry Admin',
        passwordHash,
        role: 'ADMIN',
        isActive: true,
        siteAccesses: {
          create: { siteId: skdEmpireId, role: 'ADMIN' },
        },
      },
    });
    adminId = adminUser.id;

    const editorUser = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        fullName: 'E2E Enquiry Editor',
        passwordHash,
        role: 'EDITOR',
        isActive: true,
        siteAccesses: {
          create: { siteId: skdEmpireId, role: 'EDITOR' },
        },
      },
    });
    editorId = editorUser.id;

    const viewerUser = await prisma.adminUser.create({
      data: {
        email: viewerEmail,
        fullName: 'E2E Enquiry Viewer',
        passwordHash,
        role: 'VIEWER',
        isActive: true,
        siteAccesses: {
          create: { siteId: skdEmpireId, role: 'VIEWER' },
        },
      },
    });
    viewerId = viewerUser.id;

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
    if (createdEnquiryIds.length > 0) {
      await prisma.enquiryStatusHistory.deleteMany({
        where: { enquiryId: { in: createdEnquiryIds } },
      });
      await prisma.enquiryNote.deleteMany({
        where: { enquiryId: { in: createdEnquiryIds } },
      });
      await prisma.enquiry.deleteMany({
        where: { id: { in: createdEnquiryIds } },
      });
    }
    if (testProjectId) {
      await prisma.projectSite.deleteMany({ where: { projectId: testProjectId } });
      await prisma.project.delete({ where: { id: testProjectId } }).catch(() => undefined);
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

  it('rejects invalid public payloads and blocks honeypot spam', async () => {
    await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'A',
        email: 'not-an-email',
        mobile: '123',
        consent: false,
      })
      .expect(400);

    const spamRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Bot User',
        email: 'bot@example.com',
        mobile: '9876543210',
        consent: true,
        website: 'https://spam.example.com',
      })
      .expect(400);
    expect(spamRes.body.message).toBeDefined();
  });

  it('persists public brochure enquiry with project association and prevents idempotency duplicates', async () => {
    const idempotencyKey = `e2e-idem-${suffix}`;
    const payload = {
      fullName: '=cmd|calc!A0',
      email: `lead-${suffix}@example.com`,
      mobile: '+91 98765 43210',
      project: 'Ignored Client Label',
      projectSlug: testProjectSlug,
      message: 'Please share the brochure.',
      consent: true,
      source: 'BROCHURE_DOWNLOAD',
      brochureTitle: 'Masterplan PDF',
      idempotencyKey,
    };

    const firstRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send(payload)
      .expect(201);

    expect(firstRes.body.status).toBe('NEW');
    expect(firstRes.body.id).toBeDefined();
    expect(firstRes.body.duplicate).toBe(false);
    const enquiryId = firstRes.body.id as string;
    createdEnquiryIds.push(enquiryId);

    // Retry with same idempotencyKey -> returns same id without duplicating row
    const retryRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send(payload)
      .expect(201);

    expect(retryRes.body.id).toBe(enquiryId);
    expect(retryRes.body.duplicate).toBe(true);

    const saved = await prisma.enquiry.findUniqueOrThrow({
      where: { id: enquiryId },
      include: { statusHistory: true },
    });
    expect(saved.projectId).toBe(testProjectId);
    expect(saved.projectNameSnapshot).toBe('E2E Enquiry Tower');
    expect(saved.source).toBe('BROCHURE_DOWNLOAD');
    expect(saved.brochureTitleSnapshot).toBe('Masterplan PDF');
    expect(saved.statusHistory).toHaveLength(1);
    expect(saved.statusHistory[0].toStatus).toBe('NEW');
  });

  it('enforces site isolation and RBAC across VIEWER, EDITOR, and ADMIN', async () => {
    const enquiryId = createdEnquiryIds[0];

    // Unauthenticated rejected
    await request(app.getHttpServer())
      .get('/api/admin/enquiries?site=skd-empire')
      .expect(401);

    // Site isolation: skd-empire-only admin cannot access skd-india
    await request(app.getHttpServer())
      .get('/api/admin/enquiries?site=skd-india')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(403);

    // VIEWER can read summary and list, cannot update, add note, or export
    await request(app.getHttpServer())
      .get('/api/admin/enquiries/summary?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/admin/enquiries/${enquiryId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({ status: 'CONTACTED' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/admin/enquiries/export?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(403);

    // EDITOR can update status & add internal notes, cannot export or anonymize
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/admin/enquiries/${enquiryId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        status: 'FOLLOW_UP',
        assignedToId: editorId,
        followUpAt: '2026-12-20T10:00:00.000Z',
      })
      .expect(200);
    expect(patchRes.body.status).toBe('FOLLOW_UP');
    expect(patchRes.body.assignedToId).toBe(editorId);

    const noteRes = await request(app.getHttpServer())
      .post(`/api/admin/enquiries/${enquiryId}/notes?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ note: 'Called client, requested callback tomorrow.' })
      .expect(201);
    expect(noteRes.body.note).toContain('Called client');

    await request(app.getHttpServer())
      .get('/api/admin/enquiries/export?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/admin/enquiries/${enquiryId}/anonymize?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .expect(403);

    // Detail includes status history & notes
    const detailRes = await request(app.getHttpServer())
      .get(`/api/admin/enquiries/${enquiryId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(detailRes.body.statusHistory.length).toBeGreaterThanOrEqual(2);
    expect(detailRes.body.notes).toHaveLength(1);

    // ADMIN CSV export escapes formula injection
    const csvRes = await request(app.getHttpServer())
      .get('/api/admin/enquiries/export?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=cmd|calc!A0");

    // Dashboard overview exposes real enquiryMetrics
    const dashRes = await request(app.getHttpServer())
      .get('/api/admin/dashboard/overview?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);
    expect(dashRes.body.enquiryMetrics).toBeDefined();
    expect(dashRes.body.enquiryMetrics.newEnquiriesToday).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.enquiryMetrics.pendingFollowUps).toBeGreaterThanOrEqual(1);

    // ADMIN anonymize scrubs PII
    const anonRes = await request(app.getHttpServer())
      .post(`/api/admin/enquiries/${enquiryId}/anonymize?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(201);
    expect(anonRes.body.anonymizedAt).toBeDefined();

    const scrubbed = await prisma.enquiry.findUniqueOrThrow({ where: { id: enquiryId } });
    expect(scrubbed.fullName).toBe('Anonymized Lead');
    expect(scrubbed.email).toMatch(/^anonymized-.*@redacted\.invalid$/);
    expect(scrubbed.anonymizedAt).not.toBeNull();
  });
});
