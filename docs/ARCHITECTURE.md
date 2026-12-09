# Architecture — `skdindia_backend`

## 1. Purpose & Vision

`skdindia_backend` is the centralized, multi-site Headless CMS and Lead Management backend for the **SKD Group**. It is designed to power exactly two websites — **SKD Empire** (`skd-empire`) and **SKD India** (`skd-india`) — from a single NestJS + PostgreSQL codebase.

## 2. Technology Stack

- **Runtime & Framework**: Node.js (v24), NestJS v12 (TypeScript, ESM)
- **Database**: PostgreSQL 17
- **ORM & Driver**: Prisma v7 (`@prisma/client` + `@prisma/adapter-pg` + `pg`)
- **Validation**: `class-validator` + `class-transformer` via global `ValidationPipe`
- **API Docs**: `@nestjs/swagger` (OpenAPI 3.0 at `/api/docs`)
- **Testing**: Vitest + Supertest (`npm test`, `npm run test:e2e`)
- **Auth (Phase 2+)**: JWT Access + Refresh Token rotation, RBAC Guards

## 3. Multi-Site CMS Architecture

Every content and lead entity in the CMS is **site-aware** via `Site` (`siteId` / `siteKey`):

1. **Tenant Resolution**:
   - Public read endpoints resolve the target site via `X-Site-Key` header or `:siteKey` / `?site=` query parameter (`skd-empire` or `skd-india`).
   - Admin endpoints operate with site-scoped or cross-site permissions based on the authenticated `AdminUser` role and `AdminSiteAccess` records.
2. **Shared vs. Site-Specific Content**:
   - **Projects & Media** can belong to a primary site or be linked across both SKD Group sites (`skd-empire` and `skd-india`) via `ProjectSite` and `MediaAsset.isShared`.
   - **Pages, Sections, Navigation, Settings, and SEO** are strictly scoped per `Site` (`siteId`) so each brand retains its own layout, domain, contact details, and metadata.
3. **Content Publishing Workflow**:
   - Content entities (`Page`, `Project`, `Testimonial`) follow a `DRAFT` → `REVIEW` (optional) → `PUBLISHED` → `ARCHIVED` lifecycle.
   - Public APIs return only `PUBLISHED` records by default.
   - Admin APIs support previewing `DRAFT` records and recording every state transition in `AuditLog`.

## 4. Modular Backend Structure

```text
src/
├── main.ts                     # Bootstrap: /api prefix, CORS, ValidationPipe, Swagger (/api/docs), port 4000
├── app.module.ts               # Root module wiring ConfigModule, PrismaModule, HealthModule, domain modules
├── prisma/
│   ├── prisma.module.ts        # Global Prisma module
│   └── prisma.service.ts       # PrismaClient with PrismaPg adapter & connection lifecycle
├── health/
│   ├── health.module.ts
│   └── health.controller.ts    # GET /api/health
└── modules/
    ├── auth/                   # JWT auth, refresh token rotation, guards (Phase 2)
    ├── admin-users/            # Admin accounts & RBAC roles (Phase 2)
    ├── sites/                  # Multi-site registry & domain config
    ├── projects/               # Real estate projects, galleries, sector details, highlights
    ├── pages/                  # Dynamic pages & reusable CMS sections
    ├── media/                  # Media assets, CDN/storage keys, alt text
    ├── enquiries/              # Public lead capture & CRM workflow
    ├── testimonials/           # Client testimonials per site/project
    ├── seo/                    # Per-route & per-entity SEO/OpenGraph metadata
    ├── settings/               # Site navigation, footer, contact info, feature flags
    └── audit-logs/             # Immutable admin action & publishing audit trail
```

## 5. Security & Operational Baseline (Phase 1)

- Global API prefix `/api`
- Strict CORS allowlist driven by `CORS_ORIGINS` environment variable
- Global `ValidationPipe` with `whitelist: true` and `forbidNonWhitelisted: true`
- Environment-driven configuration (`@nestjs/config`), with `.env` excluded from Git
- No hardcoded credentials or secrets
