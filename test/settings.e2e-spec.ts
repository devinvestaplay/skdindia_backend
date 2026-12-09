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

describe('Settings & Admin Security — SKD Empire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = Date.now();
  const testPassword = 'SettingsPass#2026!';
  const adminEmail = `set-admin-${suffix}@skdgroup.test`;
  const siteAdminEmail = `set-siteadmin-${suffix}@skdgroup.test`;
  const viewerEmail = `set-viewer-${suffix}@skdgroup.test`;

  let adminId = '';
  let siteAdminId = '';
  let viewerId = '';
  let skdEmpireId = '';

  let adminToken = '';
  let siteAdminToken = '';
  let viewerToken = '';

  let previousCompanySetting: unknown = null;
  let previousContactSetting: unknown = null;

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

    // Backup any existing company/contact settings so we restore cleanly
    previousCompanySetting = await prisma.siteSetting.findUnique({
      where: { siteId_key: { siteId: skdEmpireId, key: 'settings.company' } },
    });
    previousContactSetting = await prisma.siteSetting.findUnique({
      where: { siteId_key: { siteId: skdEmpireId, key: 'settings.contact' } },
    });

    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });

    const superAdmin = await prisma.adminUser.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Settings Super Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    });
    adminId = superAdmin.id;

    const siteAdmin = await prisma.adminUser.create({
      data: {
        email: siteAdminEmail,
        passwordHash,
        fullName: 'Settings Site Admin',
        role: 'ADMIN',
        isActive: true,
        siteAccesses: { create: { siteId: skdEmpireId, role: 'ADMIN' } },
      },
    });
    siteAdminId = siteAdmin.id;

    const viewer = await prisma.adminUser.create({
      data: {
        email: viewerEmail,
        passwordHash,
        fullName: 'Settings Viewer',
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
    siteAdminToken = await login(siteAdminEmail);
    viewerToken = await login(viewerEmail);
  });

  afterAll(async () => {
    const restoreOrDelete = async (key: string, prev: unknown) => {
      const prevObj = prev as { jsonValue?: unknown } | null;
      if (prevObj) {
        await prisma.siteSetting.update({
          where: { siteId_key: { siteId: skdEmpireId, key } },
          data: { jsonValue: prevObj.jsonValue as never },
        });
      } else {
        await prisma.siteSetting.deleteMany({
          where: { siteId: skdEmpireId, key },
        });
      }
    };
    await restoreOrDelete('settings.company', previousCompanySetting);
    await restoreOrDelete('settings.contact', previousContactSetting);

    const userIds = [adminId, siteAdminId, viewerId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it('enforces site isolation and role permissions on settings endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/settings?site=skd-india')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/public/sites/skd-india/settings')
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/admin/settings?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .expect(200);

    await request(app.getHttpServer())
      .patch('/api/admin/settings/company?site=skd-empire')
      .set('Cookie', [`skd_access_token=${viewerToken}`])
      .send({ companyName: 'Viewer Blocked' })
      .expect(403);
  });

  it('validates settings DTOs and rejects unknown fields', async () => {
    await request(app.getHttpServer())
      .patch('/api/admin/settings/cookies?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({ gaMeasurementId: 'INVALID-ID' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/admin/settings/company?site=skd-empire')
      .set('Cookie', [`skd_access_token=${adminToken}`])
      .send({ unknownDesignField: 'red' })
      .expect(400);
  });

  it('updates settings with audit logs and separates private from public fields', async () => {
    await request(app.getHttpServer())
      .patch('/api/admin/settings/contact?site=skd-empire')
      .set('Cookie', [`skd_access_token=${siteAdminToken}`])
      .send({
        defaultSalesEmail: 'sales@skdempire.example',
        whatsappNumber: '+919876543210',
        enquiryNotificationRecipients: ['internal-lead@skdgroup.test'],
        defaultLeadAssignee: 'Team Lead',
        notificationsEnabled: true,
      })
      .expect(200);

    const publicRes = await request(app.getHttpServer())
      .get('/api/public/sites/skd-empire/settings')
      .expect(200);

    expect(publicRes.body.contact.defaultSalesEmail).toBe('sales@skdempire.example');
    expect(publicRes.body.contact.whatsappNumber).toBe('+919876543210');
    expect(publicRes.body.contact.enquiryNotificationRecipients).toBeUndefined();
    expect(publicRes.body.contact.defaultLeadAssignee).toBeUndefined();
    expect(publicRes.body.contact.notificationsEnabled).toBeUndefined();

    const audit = await prisma.auditLog.findFirst({
      where: {
        actorId: siteAdminId,
        siteId: skdEmpireId,
        entityType: 'SiteSetting',
        action: 'UPDATE',
      },
    });
    expect(audit).not.toBeNull();
  });

  it('prevents privilege escalation and supports secure password change', async () => {
    // Site ADMIN cannot promote themselves or others to SUPER_ADMIN
    await request(app.getHttpServer())
      .patch(`/api/admin/users/${viewerId}/access?site=skd-empire`)
      .set('Cookie', [`skd_access_token=${siteAdminToken}`])
      .send({ role: 'SUPER_ADMIN' })
      .expect(403);

    // Site ADMIN can change own password
    await request(app.getHttpServer())
      .post('/api/admin/users/change-password')
      .set('Cookie', [`skd_access_token=${siteAdminToken}`])
      .send({
        currentPassword: testPassword,
        newPassword: 'NewSecurePass#2026!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: siteAdminEmail, password: 'NewSecurePass#2026!' })
      .expect(200);
  });
});
