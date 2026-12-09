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

## 5. Authentication, Session & Site-Scoped Authorization (Phase 3)

- **Password Hashing**: `argon2` (`Argon2id`) via `AuthService`. No plaintext passwords or public admin registration endpoints exist.
- **Bootstrap CLI**: Initial `SUPER_ADMIN` accounts are created locally via `npm run admin:bootstrap` (`src/cli/bootstrap-admin.ts`) with interactive hidden password input (minimum 12 characters).
- **JWT & Refresh Token Rotation**:
  - Short-lived JWT access tokens (`JWT_ACCESS_TTL_SECONDS`, default `900`s) signed with `JWT_ACCESS_SECRET`.
  - Opaque 384-bit random refresh tokens hashed with SHA-256 and persisted in `RefreshToken`.
  - Refreshing rotates the token and revokes the old one. Presenting a previously revoked refresh token triggers **replay detection**, revoking all active sessions for that `AdminUser`.
- **HttpOnly Cookie & Same-Origin Next.js BFF**:
  - NestJS sets `skd_access_token` (`Path=/api`) and `skd_refresh_token` (`Path=/api/auth`) as `HttpOnly`, `SameSite=lax` (or `COOKIE_SAME_SITE`), `Secure` in production.
  - The `skdempire` Next.js app proxies `/admin/*` requests through same-origin BFF Route Handlers (`/api/admin/*`) using server-only `CMS_BACKEND_URL`, keeping tokens out of `localStorage`/`sessionStorage` and client JavaScript.
- **RBAC & Site-Scoped Authorization**:
  - `JwtAuthGuard` validates Bearer or `skd_access_token` cookies and verifies `AdminUser.isActive`.
  - `RolesGuard` enforces global `AdminRole` (`SUPER_ADMIN`, `ADMIN`, `EDITOR`, `VIEWER`).
  - `SiteAccessGuard` resolves `X-Site-Key` or `?site=` (`skd-empire` or `skd-india`) and verifies `AdminSiteAccess` (`ADMIN`, `EDITOR`, `VIEWER`), granting `SUPER_ADMIN` access to all active sites.
- **Rate Limiting**: `@nestjs/throttler` protects `POST /api/auth/login` and `POST /api/auth/refresh`.

## 6. Environment Variables & Local Development

### Backend (`skdindia_backend/.env`)
- `NODE_ENV`, `PORT` (`4000`), `CORS_ORIGINS`
- `DATABASE_URL` (PostgreSQL 17 `skdindia_cms`)
- `JWT_ACCESS_SECRET` (required, >= 32 chars), `JWT_ACCESS_TTL_SECONDS` (`900`), `REFRESH_TOKEN_TTL_DAYS` (`7`)
- `COOKIE_SECURE` (`false` in local HTTP dev, `true` in HTTPS production), `COOKIE_SAME_SITE` (`lax`)

### Frontend (`skdempire/.env.local`)
- `CMS_BACKEND_URL` (server-only, e.g. `http://127.0.0.1:4000` locally or internal backend URL in production)

### Local Development
1. Start backend (`skdindia_backend`): `npm run start:dev` (port `4000`).
2. Bootstrap first `SUPER_ADMIN`: `npm run admin:bootstrap`.
3. Start frontend (`skdempire`): `npm run dev` (port `3000`), then visit `http://localhost:3000/admin/login`.

## 7. Security & Operational Baseline

- Global API prefix `/api`
- Strict CORS allowlist driven by `CORS_ORIGINS` environment variable
- Global `ValidationPipe` with `whitelist: true` and `forbidNonWhitelisted: true`
- Environment-driven configuration (`@nestjs/config`), with `.env` excluded from Git
- No hardcoded credentials or secrets
