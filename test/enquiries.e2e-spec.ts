import 'dotenv/config';
import { ConflictException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { EnquiriesService } from '../src/modules/enquiries/enquiries.service.js';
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
  let secondProjectId = '';
  const testProjectSlug = `e2e-enquiry-project-${suffix}`;
  const secondProjectSlug = `e2e-enquiry-project-2-${suffix}`;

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

    const project2 = await prisma.project.create({
      data: {
        slug: secondProjectSlug,
        name: 'E2E Enquiry Villa',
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
    secondProjectId = project2.id;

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
    const projIds = [testProjectId, secondProjectId].filter(Boolean);
    if (projIds.length > 0) {
      await prisma.projectEnquiryDailyLock.deleteMany({
        where: { projectId: { in: projIds } },
      });
      await prisma.projectSite.deleteMany({ where: { projectId: { in: projIds } } });
      await prisma.project.deleteMany({ where: { id: { in: projIds } } });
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

  it('enforces same-day duplicate project enquiry prevention with 409 Conflict and concurrency safety', async () => {
    // 1. Same phone (+91 98765 43210 already submitted for testProjectSlug in earlier test)
    //    Submitting again with national format 9876543210 and new idempotencyKey -> 409 Conflict
    const dupRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Duplicate Visitor',
        email: `dup-${suffix}@example.com`,
        mobile: '9876543210',
        projectSlug: testProjectSlug,
        consent: true,
        source: 'PROJECT_ENQUIRY',
        idempotencyKey: `dup-key-${suffix}`,
      })
      .expect(409);

    expect(dupRes.body.code).toBe('PROJECT_ENQUIRY_ALREADY_SUBMITTED');
    expect(dupRes.body.eligibleAgainAt).toBeDefined();
    expect(dupRes.body.enquiryId).toBeUndefined();

    // 2. Same phone for DIFFERENT project on same day -> 201 Accepted
    const diffProjRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Same Visitor Other Project',
        email: `other-proj-${suffix}@example.com`,
        mobile: '09876543210',
        projectSlug: secondProjectSlug,
        consent: true,
        source: 'PROJECT_ENQUIRY',
        idempotencyKey: `other-proj-${suffix}`,
      })
      .expect(201);
    createdEnquiryIds.push(diffProjRes.body.id as string);

    // 3. Concurrent submissions for different phone on secondProjectSlug -> 1 succeeds, 1 gets 409
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/public/sites/skd-empire/enquiries')
        .send({
          fullName: 'Concurrent A',
          email: `conc-a-${suffix}@example.com`,
          mobile: '9811122233',
          projectSlug: secondProjectSlug,
          consent: true,
          idempotencyKey: `conc-1-${suffix}`,
        }),
      request(app.getHttpServer())
        .post('/api/public/sites/skd-empire/enquiries')
        .send({
          fullName: 'Concurrent B',
          email: `conc-b-${suffix}@example.com`,
          mobile: '+919811122233',
          projectSlug: secondProjectSlug,
          consent: true,
          idempotencyKey: `conc-2-${suffix}`,
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    const winner = r1.status === 201 ? r1 : r2;
    createdEnquiryIds.push(winner.body.id as string);

    // 4. Hardcoded frontend project without a DB Project row (e.g. YEIDA Sector 18 Residential Plots)
    const hardcodedPhone = `98${String(suffix).slice(-8).padStart(8, '0')}`;
    const hardcodedFirst = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Hardcoded Project Visitor',
        email: `hc-1-${suffix}@example.com`,
        mobile: `+91 ${hardcodedPhone}`,
        project: 'YEIDA Sector 18 Residential Plots',
        consent: true,
        source: 'PROJECT_ENQUIRY',
        idempotencyKey: `hc-1-${suffix}`,
      })
      .expect(201);
    createdEnquiryIds.push(hardcodedFirst.body.id as string);

    // Same visitor submitting via slug/different phone format on same IST day -> 409 Conflict
    const hardcodedDup = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Hardcoded Project Visitor',
        email: `hc-2-${suffix}@example.com`,
        mobile: `0${hardcodedPhone}`,
        project: 'YEIDA Sector 18 Residential Plots',
        projectSlug: 'yeida-sector-18-residential-plots',
        consent: true,
        source: 'PROJECT_ENQUIRY',
        idempotencyKey: `hc-2-${suffix}`,
      })
      .expect(409);
    expect(hardcodedDup.body.code).toBe('PROJECT_ENQUIRY_ALREADY_SUBMITTED');

    const hardcodedRows = await prisma.enquiry.count({
      where: {
        id: { in: [hardcodedFirst.body.id as string] },
        mobile: `+91${hardcodedPhone}`,
      },
    });
    expect(hardcodedRows).toBe(1);

    // 5. Same phone and project on the next IST calendar day is accepted
    await prisma.projectEnquiryDailyLock.update({
      where: { enquiryId: hardcodedFirst.body.id as string },
      data: { businessDate: '2026-01-01' },
    });
    const nextDayRes = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'Hardcoded Visitor Next Day',
        email: `nextday-${suffix}@example.com`,
        mobile: hardcodedPhone,
        project: 'YEIDA Sector 18 Residential Plots',
        consent: true,
        source: 'PROJECT_ENQUIRY',
        idempotencyKey: `nextday-${suffix}`,
      })
      .expect(201);
    createdEnquiryIds.push(nextDayRes.body.id as string);

    // 6. General enquiry without a project retains existing behavior (not blocked by daily project lock)
    const gen1 = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'General Visitor One',
        email: `gen-1-${suffix}@example.com`,
        mobile: hardcodedPhone,
        project: 'General Enquiry',
        consent: true,
        source: 'GENERAL_ENQUIRY',
        idempotencyKey: `gen-1-${suffix}`,
      })
      .expect(201);
    createdEnquiryIds.push(gen1.body.id as string);

    const gen2 = await request(app.getHttpServer())
      .post('/api/public/sites/skd-empire/enquiries')
      .send({
        fullName: 'General Visitor Two',
        email: `gen-2-${suffix}@example.com`,
        mobile: hardcodedPhone,
        project: 'General Enquiry',
        consent: true,
        source: 'GENERAL_ENQUIRY',
        idempotencyKey: `gen-2-${suffix}`,
      })
      .expect(201);
    createdEnquiryIds.push(gen2.body.id as string);

    // 7. Ten simultaneous submissions for the same project & phone -> exactly 1 accepted, 9 blocked by ConflictException
    const enquiriesService = app.get(EnquiriesService);
    const burstPhone = `97${String(suffix).slice(-8).padStart(8, '0')}`;
    const burstResults = await Promise.allSettled(
      Array.from({ length: 10 }, (_, idx) =>
        enquiriesService.createPublicEnquiry('skd-empire', {
          fullName: `Burst Visitor ${idx}`,
          email: `burst-${idx}-${suffix}@example.com`,
          mobile: idx % 2 === 0 ? burstPhone : `+91 ${burstPhone}`,
          project: 'YEIDA Sector 18 Residential Plots',
          consent: true,
          source: 'PROJECT_ENQUIRY',
          idempotencyKey: `burst-${idx}-${suffix}`,
        }),
      ),
    );
    const burstAccepted = burstResults.filter(
      (r): r is PromiseFulfilledResult<{ id: string; status: string; createdAt: Date }> =>
        r.status === 'fulfilled',
    );
    const burstRejected = burstResults.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(burstAccepted).toHaveLength(1);
    expect(burstRejected).toHaveLength(9);
    for (const rej of burstRejected) {
      expect(rej.reason).toBeInstanceOf(ConflictException);
    }
    createdEnquiryIds.push(burstAccepted[0].value.id);

    const burstDbCount = await prisma.enquiry.count({
      where: {
        mobile: `+91${burstPhone}`,
        projectNameSnapshot: 'YEIDA Sector 18 Residential Plots',
      },
    });
    expect(burstDbCount).toBe(1);
  });
});
