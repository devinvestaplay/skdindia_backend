# API Contracts — `skdindia_backend`

Base URL prefix: `/api`  
Interactive Swagger/OpenAPI UI: `/api/docs`

## 1. Implemented Endpoints (Phases 1–3)

### `GET /api/health`
Verifies that the NestJS service is up and accepting requests.

**Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "skdindia-backend"
}
```

### Authentication (`/api/auth/*`)
- `POST /api/auth/login` — Rate-limited (`15/min`). Validates email/password via Argon2id, issues `skd_access_token` and `skd_refresh_token` HttpOnly cookies, logs `LOGIN` in `AuditLog`.
- `POST /api/auth/refresh` — Rate-limited (`20/min`). Rotates refresh token from `skd_refresh_token` cookie (or body). Detects token replay and revokes all active sessions for the user on reuse.
- `POST /api/auth/logout` — Revokes refresh token, clears HttpOnly cookies, and logs `LOGOUT`.
- `GET /api/auth/me` — Protected (`JwtAuthGuard`). Returns authenticated `AdminUser` profile (no `passwordHash`) and authorized `sites` (`skd-empire`, `skd-india`).

### Admin Sites & Dashboard (`/api/admin/*`)
- `GET /api/admin/sites` — Protected (`JwtAuthGuard`). Returns active sites authorized for the current admin.
- `GET /api/admin/dashboard/overview?site=<siteKey>` — Protected (`JwtAuthGuard`, `SiteAccessGuard`). Returns real PostgreSQL counts (`totalProjects`, `publishedProjects`, `draftProjects`, `newEnquiries`, `totalEnquiries`, `publishedPages`, `mediaAssets`) scoped to the selected site.
- `GET /api/admin/dashboard/recent-activity?site=<siteKey>&limit=15` — Protected (`JwtAuthGuard`, `SiteAccessGuard`). Returns recent `AuditLog` entries scoped to the selected site.

---

## 2. Planned Phase 2+ Endpoints (Design Reference)

> None of the endpoints below are implemented in Phase 1. They define the target REST contracts for Phase 2+.

### 2.1 Public Content & Lead Endpoints (Site-Scoped via `X-Site-Key` or `?site=`)
Supported `siteKey` values: `skd-empire`, `skd-india`. All public reads enforce `siteId` isolation and return only `PUBLISHED` records.
- `GET /api/public/sites/:siteKey/bootstrap` — Site settings, navigation, footer, default SEO
- `GET /api/public/sites/:siteKey/pages/:slug` — Published page with ordered visible `PageSection`s and SEO metadata
- `GET /api/public/sites/:siteKey/projects` — Published projects (filterable by `category`, `status`, `featured`, `flagship`)
- `GET /api/public/sites/:siteKey/projects/:slug` — Full project detail, gallery, and sector details
- `GET /api/public/sites/:siteKey/testimonials` — Published client testimonials
- `POST /api/public/sites/:siteKey/enquiries` — Submit lead from `EnquiryForm` (`fullName`, `email`, `mobile`, `project`, `message`, `consent`)

### 2.2 Auth & Admin Endpoints (JWT Bearer + RBAC)
- `POST /api/auth/login` — Issue access + refresh tokens
- `POST /api/auth/refresh` — Rotate refresh token
- `POST /api/auth/logout` — Revoke refresh token
- `GET /api/auth/me` — Current authenticated admin profile
- `CRUD /api/admin/sites` — Manage SKD Group sites
- `CRUD /api/admin/users` — Manage admin users & roles
- `CRUD /api/admin/projects` — Manage projects, galleries, publishing status
- `CRUD /api/admin/pages` & `/api/admin/pages/:id/sections` — Manage pages & reusable sections
- `CRUD /api/admin/media` — Upload/register and manage media assets
- `GET / PATCH /api/admin/enquiries` — Triage and update lead status/notes
- `CRUD /api/admin/testimonials` — Manage client testimonials
- `CRUD /api/admin/seo` — Manage SEO metadata
- `GET / PUT /api/admin/settings` — Manage site navigation, contact, and feature settings
- `GET /api/admin/audit-logs` — Query immutable audit trail
