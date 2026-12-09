import 'dotenv/config';
import { rm } from 'node:fs/promises';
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

describe('Project Media Management — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'MediaTestPass#2026!';
  const adminEmail = `media-admin-${suffix}@skdgroup.test`;
  const editorEmail = `media-editor-${suffix}@skdgroup.test`;
  const viewerEmail = `media-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let editorId = '';
  let viewerId = '';
  let skdEmpireId = '';

  let adminToken = '';
  let editorToken = '';
  let viewerToken = '';

  const createdProjectIds: string[] = [];
  const createdMediaIds: string[] = [];
  const uploadedFilesToRemove: string[] = [];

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
        passwordHash,
        fullName: 'Media Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });
    adminId = admin.id;

    const editor = await prisma.adminUser.create({
      data: {
        email: editorEmail,
        passwordHash,
        fullName: 'Media Editor',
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
        fullName: 'Media Viewer',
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
    for (const storageKey of uploadedFilesToRemove) {
      await rm(join(process.cwd(), 'uploads', storageKey), { force: true });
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

  it('enforces permissions on media upload and external URL registration', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/projects/media/external-url?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({ url: 'https://example.com/photo.webp', mediaType: 'IMAGE' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/admin/projects/media/external-url?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({ url: 'ftp://invalid.example.com/photo.webp', mediaType: 'IMAGE' })
      .expect(400);
  });

  it('supports original image upload, external URL, YouTube validation, gallery ordering, documents, and draft/publish separation', async () => {
    // 1. Upload original PNG bytes untouched
    const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    const uploadRes = await request(app.getHttpServer())
      .post('/api/admin/projects/media/upload?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .attach('file', pngBytes, { filename: 'pixel.png', contentType: 'image/png' })
      .expect(201);

    const uploadedImageId = uploadRes.body.id as string;
    createdMediaIds.push(uploadedImageId);
    uploadedFilesToRemove.push(uploadRes.body.storageKey as string);
    expect(uploadRes.body.sizeBytes).toBe(pngBytes.length);
    expect(uploadRes.body.mediaType).toBe('IMAGE');

    // 2. Register external image URL
    const extRes = await request(app.getHttpServer())
      .post('/api/admin/projects/media/external-url?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        url: 'https://cdn.example.com/skd/exterior.webp',
        altText: 'Exterior View',
        mediaType: 'IMAGE',
      })
      .expect(201);
    const externalImageId = extRes.body.id as string;
    createdMediaIds.push(externalImageId);

    // 3. Create two independent projects to verify isolation
    const p1Res = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        slug: `media-proj-1-${suffix}`,
        name: 'SKD Dholera Smart Enclave',
        category: 'TOWNSHIP',
      })
      .expect(201);
    const project1Id = p1Res.body.id as string;
    createdProjectIds.push(project1Id);

    const p2Res = await request(app.getHttpServer())
      .post('/api/admin/projects?site=skd-empire')
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        slug: `media-proj-2-${suffix}`,
        name: 'YEIDA Sector 20',
        category: 'PLOTTED_DEVELOPMENT',
      })
      .expect(201);
    const project2Id = p2Res.body.id as string;
    createdProjectIds.push(project2Id);

    // 4. Reject invalid YouTube URL
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${project1Id}/videos?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        videos: [
          {
            sourceType: 'YOUTUBE',
            videoUrl: 'https://vimeo.com/123456789',
          },
        ],
      })
      .expect(400);

    // 5. Save ordered gallery, YouTube video (10s loop), and PDF document on project1
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${project1Id}/gallery?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        coverMediaId: uploadedImageId,
        galleryItems: [
          { mediaId: externalImageId, altText: 'First', caption: 'Caption 1', sortOrder: 0 },
          { mediaId: uploadedImageId, altText: 'Second', caption: 'Caption 2', sortOrder: 1 },
        ],
      })
      .expect(200);

    const videoRes = await request(app.getHttpServer())
      .put(`/api/admin/projects/${project1Id}/videos?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        videos: [
          {
            sourceType: 'YOUTUBE',
            title: 'Dholera Showcase',
            videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            autoplay: true,
            muted: true,
            loop: true,
            startSeconds: 0,
            durationSeconds: 10,
            showControls: false,
            sortOrder: 0,
          },
        ],
      })
      .expect(200);

    expect(videoRes.body.videos).toHaveLength(1);
    expect(videoRes.body.videos[0].youtubeVideoId).toBe('dQw4w9WgXcQ');
    expect(videoRes.body.videos[0].durationSeconds).toBe(10);

    const docRes = await request(app.getHttpServer())
      .put(`/api/admin/projects/${project1Id}/documents?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        documents: [
          {
            title: 'Project Brochure',
            downloadLabel: 'Download Brochure',
            documentUrl: 'https://cdn.example.com/skd/brochure-v1.pdf',
            isVisible: true,
            sortOrder: 0,
          },
        ],
      })
      .expect(200);

    expect(docRes.body.documents).toHaveLength(1);
    expect(docRes.body.documents[0].title).toBe('Project Brochure');

    // Verify project2 remains completely isolated (0 gallery, 0 videos, 0 docs)
    const p2Detail = await request(app.getHttpServer())
      .get(`/api/admin/projects/${project2Id}?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);
    expect(p2Detail.body.galleryItems).toHaveLength(0);
    expect(p2Detail.body.videos).toHaveLength(0);
    expect(p2Detail.body.documents).toHaveLength(0);

    // 6. Publish project1
    await request(app.getHttpServer())
      .post(`/api/admin/projects/${project1Id}/publish?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(200);

    // 7. Save draft changes to videos & documents — published snapshot MUST stay unchanged!
    await request(app.getHttpServer())
      .put(`/api/admin/projects/${project1Id}/documents?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${editorToken}`])
      .send({
        documents: [
          {
            title: 'Project Brochure v2 (Draft)',
            downloadLabel: 'Download v2',
            documentUrl: 'https://cdn.example.com/skd/brochure-v2.pdf',
            isVisible: false,
            sortOrder: 0,
          },
        ],
      })
      .expect(200);

    const publishedRes = await request(app.getHttpServer())
      .get(`/api/admin/projects/${project1Id}/published?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);

    expect(publishedRes.body.published.documents[0].title).toBe('Project Brochure');
    expect(publishedRes.body.published.videos[0].youtubeVideoId).toBe('dQw4w9WgXcQ');
  });
});
