# Development Plan — `skdindia_backend`

## Phase 1 — Backend Foundation (Completed)
- Inspect `skdempire` Next.js frontend and audit all routes, sections, data models, forms, and media.
- Initialize NestJS v12 (TypeScript, ESM, Vitest) inside `skdindia_backend`.
- Configure port `4000`, `/api` global prefix, environment-driven CORS, global `ValidationPipe`, and Swagger at `/api/docs`.
- Configure PostgreSQL + Prisma 7 (`@prisma/adapter-pg` + `pg`) without creating business tables yet.
- Scaffold 11 domain modules (`auth`, `admin-users`, `sites`, `projects`, `pages`, `media`, `enquiries`, `testimonials`, `seo`, `settings`, `audit-logs`).
- Implement `GET /api/health` and verify app startup, endpoints, DB connectivity, and test suite.

## Phase 2 — Database Schema & Migrations (Completed)
- Finalize `DATABASE_DESIGN.md` for the two-site architecture (`skd-empire` and `skd-india`).
- Implement 22 Prisma models and 14 enums in `prisma/schema.prisma` and apply initial PostgreSQL migration (`20261209080747_init_cms_schema`).
- Implement idempotent seed script (`prisma/seed.ts`) for `skd-empire` and `skd-india` only.
- Verify schema constraints, relationships, referential integrity, and seed idempotency via Vitest.

## Phase 3 — Admin Authentication & CMS Dashboard (Completed)
- Implement `AuthModule` with Argon2id password hashing, short-lived JWT access tokens, refresh-token rotation + replay detection, HttpOnly cookies, `JwtAuthGuard`, `RolesGuard`, `SiteAccessGuard`, and `@nestjs/throttler` rate limiting.
- Implement `src/cli/bootstrap-admin.ts` (`npm run admin:bootstrap`) for interactive `SUPER_ADMIN` creation without hardcoded passwords.
- Implement `DashboardModule` (`GET /api/admin/dashboard/overview`, `GET /api/admin/dashboard/recent-activity`) and `SitesModule` (`GET /api/admin/sites`) with real site-scoped PostgreSQL counts.
- Build `/admin/*` console in `skdempire` using same-origin Next.js BFF routes (`/api/admin/*`), server-side `<Suspense>` session protection, site switcher (`skd-empire` / `skd-india`), dashboard metrics, recent activity table, and placeholder routes for Phase 4+ modules.

## Phase 4 — Core CMS & Enquiry APIs
- Implement `ProjectsModule`, `PagesModule`, `TestimonialsModule`, `SeoModule`, `SettingsModule`.
- Implement `EnquiriesModule` (`POST /api/public/sites/:siteKey/enquiries` + admin triage endpoints) with rate limiting.
- Implement `AuditLogsModule` interceptor/service for all admin mutations.

## Phase 4 — Media Management & SKD Empire Integration
- Implement `MediaModule` (local/S3-compatible storage adapter + metadata).
- Seed/import existing `skdempire` hardcoded data (`projects`, `team`, `testimonials`, `dholera` sections, `navigation`) into CMS.
- Connect `skdempire` frontend (`NEXT_PUBLIC_ENQUIRY_ENDPOINT` and CMS read APIs) without breaking existing UI.

## Phase 5 — SKD India Onboarding & Production Hardening
- Onboard `skd-india` site settings, pages, and site-scoped content.
- Add caching, production hardening, and CI/CD deployment pipelines.
