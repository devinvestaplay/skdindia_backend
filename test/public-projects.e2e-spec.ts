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

describe('Public Projects API — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'PublicTestPass#2026!';
  const adminEmail = `pub-admin-${suffix}@skdgroup.test`;

  let adminId = '';
  let adminToken = '';
  const createdProjectIds: string[] = [];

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
    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });
    const admin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Public Test Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });
    adminId = admin.id;

    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: adminEmail, password: testPassword })
      .expect(200);
    adminToken = extractCookieValue(
      loginRes.headers['set-cookie'] as unknown as string[],
      'skd_access_token',
    ) as string;
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
    if (adminId) {
      await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
      await prisma.adminUser.deleteMany({ where: { id: adminId } });
    }
    await app.close();
  });

  it('rejects skd-india on public projects endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/public/sites/skd-india/projects')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/public/sites/skd-india/projects/any-slug')
      .expect(403);
  });

  it('exposes only immutable published snapshots, hides drafts, and excludes archived projects', async () => {
    const slug = `public-test-${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        slug,
        name: 'Public Snapshot Project',
        location: 'YEIDA Sector 18',
        category: 'PLOTTED_DEVELOPMENT',
        lifecycleStatus: 'OPEN_FOR_ENQUIRY',
        description: 'Published description',
        isFeatured: true,
      })
      .expect(201);
    const projectId = createRes.body.id as string;
    createdProjectIds.push(projectId);

    // 1. Draft-only project must not appear in public list or detail
    const draftListRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/projects')
      .expect(200);
    expect(
      draftListRes.body.projects.some((p: { slug: string }) => p.slug === slug),
    ).toBe(false);

    const draftDetailRes = await request(app.getHttpServer())
      .get(`/api/public/sites/skd-empire/projects/${slug}`)
      .expect(200);
    expect(draftDetailRes.body.status).toBe('DRAFT_ONLY');
    expect(draftDetailRes.body.project).toBeNull();

    // Add visible + hidden documents
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${projectId}/documents?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({
        documents: [
          {
            title: 'Visible Brochure',
            downloadLabel: 'Download',
            documentUrl: 'https://cdn.example.com/visible.pdf',
            isVisible: true,
          },
          {
            title: 'Hidden Internal Doc',
            downloadLabel: 'Hidden',
            documentUrl: 'https://cdn.example.com/hidden.pdf',
            isVisible: false,
          },
        ],
      })
      .expect(200);

    // 2. Publish project
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);

    // 3. Save a subsequent draft edit — public endpoint MUST still serve published snapshot!
    await request(app.getHttpServer())
      .patch(`/api/admin/projects/${projectId}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({ name: 'Unpublished Draft Rename' })
      .expect(200);

    const pubDetailRes = await request(app.getHttpServer())
      .get(`/api/public/sites/skd-empire/projects/${slug}`)
      .expect(200);
    expect(pubDetailRes.body.status).toBe('PUBLISHED');
    expect(pubDetailRes.body.project.name).toBe('Public Snapshot Project');
    expect(pubDetailRes.body.project.documents).toHaveLength(1);
    expect(pubDetailRes.body.project.documents[0].title).toBe('Visible Brochure');

    // 4. Archive project — disappears from projects[], appears in archivedSlugs[]
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${projectId}/archive?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);

    const archivedListRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/projects')
      .expect(200);
    expect(
      archivedListRes.body.projects.some((p: { slug: string }) => p.slug === slug),
    ).toBe(false);
    expect(archivedListRes.body.archivedSlugs).toContain(slug);

    const archivedDetailRes = await request(app.getHttpServer())
      .get(`/api/public/sites/skd-empire/projects/${slug}`)
      .expect(200);
    expect(archivedDetailRes.body.status).toBe('ARCHIVED');
    expect(archivedDetailRes.body.project).toBeNull();
  });
});
