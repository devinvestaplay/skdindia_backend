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

## Phase 3 — Authentication & Core CMS APIs
- Implement `AuthModule` (JWT access/refresh tokens, password hashing, RBAC guards) and `AdminUsersModule`.
- Implement `SitesModule`, `ProjectsModule`, `PagesModule`, `TestimonialsModule`, `SeoModule`, `SettingsModule`.
- Implement `EnquiriesModule` (`POST /api/public/sites/:siteKey/enquiries` + admin triage endpoints) with rate limiting.
- Implement `AuditLogsModule` interceptor/service for all admin mutations (append-only).

## Phase 4 — Media Management & SKD Empire Integration
- Implement `MediaModule` (local/S3-compatible storage adapter + metadata).
- Seed/import existing `skdempire` hardcoded data (`projects`, `team`, `testimonials`, `dholera` sections, `navigation`) into CMS.
- Connect `skdempire` frontend (`NEXT_PUBLIC_ENQUIRY_ENDPOINT` and CMS read APIs) without breaking existing UI.

## Phase 5 — SKD India Onboarding & Production Hardening
- Onboard `skd-india` site settings, pages, and site-scoped content.
- Add caching, production hardening, and CI/CD deployment pipelines.
