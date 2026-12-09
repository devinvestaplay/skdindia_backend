import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HealthModule } from './health/health.module.js';
import { AdminUsersModule } from './modules/admin-users/admin-users.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { EnquiriesModule } from './modules/enquiries/enquiries.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { PagesModule } from './modules/pages/pages.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { SeoModule } from './modules/seo/seo.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { SitesModule } from './modules/sites/sites.module.js';
import { TestimonialsModule } from './modules/testimonials/testimonials.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 60,
      },
    ]),
    PrismaModule,
    HealthModule,
    AuthModule,
    DashboardModule,
    AdminUsersModule,
    SitesModule,
    ProjectsModule,
    PagesModule,
    MediaModule,
    EnquiriesModule,
    TestimonialsModule,
    SeoModule,
    SettingsModule,
    AuditLogsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
