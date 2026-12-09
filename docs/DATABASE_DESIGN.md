# Database Design — `skdindia_backend`

> **Status**: Implemented in `prisma/schema.prisma` and applied to PostgreSQL (`skdindia_cms`) via migration `20261209080747_init_cms_schema`.

## 1. Multi-Site Architecture & Site-Isolation Rules

The CMS supports **exactly two websites**:
1. **SKD Empire** (`key = "skd-empire"`)
2. **SKD India** (`key = "skd-india"`)

### Site-Isolation Rules
- **Strict Tenant Scoping**: `Page`, `PageSection` (via `Page`), `Enquiry`, `Testimonial`, `SeoMeta`, and `SiteSetting` are scoped to a `Site` via `siteId`.
- **Unique Slugs & Keys**: `Site.key` is globally unique. `Page` enforces `@@unique([siteId, slug])`, allowing both `skd-empire` and `skd-india` to maintain independent `/` or `/privacy-policy` pages.
- **Controlled Sharing**:
  - `Project` records are linked to one or both sites via `ProjectSite` (`@@unique([siteId, projectId])`) with site-specific `isPrimary`, `isFeatured`, and `displayOrder`.
  - `MediaAsset` records can be site-scoped (`siteId` set, `isShared = false`) or shared safely across both sites (`isShared = true`, `siteId = null` or primary owner).
- **Admin Access Control**: `AdminSiteAccess` (`@@unique([adminUserId, siteId])`) binds non-`SUPER_ADMIN` users to specific sites with `SiteAccessRole` (`ADMIN`, `EDITOR`, `VIEWER`).
- **Historical & Audit Integrity**:
  - `Enquiry.projectId` uses `onDelete: SetNull` alongside `projectNameSnapshot` and `projectSlugSnapshot` so historical leads survive project archival or deletion. `Enquiry.siteId` uses `onDelete: Restrict`.
  - `AuditLog` is append-only at the application layer (no `updatedAt` column; application services must only insert).

---

## 2. Enums

| Enum | Values |
| :--- | :--- |
| `AdminRole` | `SUPER_ADMIN`, `ADMIN`, `EDITOR`, `VIEWER` |
| `SiteAccessRole` | `ADMIN`, `EDITOR`, `VIEWER` |
| `ProjectCategory` | `RESIDENTIAL`, `COMMERCIAL`, `MIXED_USE`, `TOWNSHIP`, `PLOTTED_DEVELOPMENT` |
| `ProjectLifecycleStatus` | `UPCOMING`, `LAUNCHED`, `ONGOING`, `OPEN_FOR_ENQUIRY`, `DELIVERED`, `SOLD_OUT` |
| `PublishStatus` | `DRAFT`, `REVIEW`, `PUBLISHED`, `ARCHIVED` |
| `PageType` | `HOME`, `UPCOMING_PROJECTS`, `PROJECT_DETAIL`, `DHOLERA`, `PRIVACY_POLICY`, `COOKIE_POLICY`, `TERMS_AND_CONDITIONS`, `CUSTOM` |
| `PageSectionType` | `HERO`, `DHOLERA_VISION`, `FLAGSHIP_RESIDENCES`, `DELIVERED_PORTFOLIO`, `TEAM`, `TESTIMONIALS`, `GROWTH_DRIVERS`, `TIMELINE`, `ACTIVATION_ZONES`, `SECTOR_DETAILS`, `PROJECT_GALLERY`, `RELATED_PROJECTS`, `RICH_TEXT`, `LEGAL_DOCUMENT`, `CTA_BANNER` |
| `RevisionEntityType` | `PAGE`, `PAGE_SECTION`, `PROJECT` |
| `MediaType` | `IMAGE`, `VIDEO`, `SVG`, `DOCUMENT` |
| `EnquiryStatus` | `NEW`, `CONTACTED`, `QUALIFIED`, `SITE_VISIT_SCHEDULED`, `CONVERTED`, `CLOSED`, `SPAM` |
| `EnquirySource` | `WEB_MODAL`, `WHATSAPP_ASSISTANT`, `CONTACT_PAGE`, `ADMIN_MANUAL`, `OTHER` |
| `SeoEntityType` | `SITE`, `PAGE`, `PROJECT` |
| `SettingValueType` | `STRING`, `NUMBER`, `BOOLEAN`, `JSON` |
| `AuditAction` | `CREATE`, `UPDATE`, `DELETE`, `PUBLISH`, `UNPUBLISH`, `ARCHIVE`, `ROLLBACK`, `LOGIN`, `LOGOUT`, `STATUS_CHANGE` |

---

## 3. Prisma Models (22 Models, UUID Primary Keys)

### 3.1 Core Sites & Permissions
- **`Site`**: `id` (UUID PK), `key` (unique), `name`, `primaryDomain`, `description`, `isActive`, `createdAt`, `updatedAt`.
- **`AdminUser`**: `id` (UUID PK), `email` (unique), `passwordHash` (hashed, never plaintext), `fullName`, `role` (`AdminRole`), `isActive`, `lastLoginAt`, `createdAt`, `updatedAt`.
- **`AdminSiteAccess`**: `id` (UUID PK), `adminUserId` (FK → `AdminUser`, `Cascade`), `siteId` (FK → `Site`, `Cascade`), `role` (`SiteAccessRole`), `createdAt`, `updatedAt`. Unique `[adminUserId, siteId]`.
- **`RefreshToken`**: `id` (UUID PK), `userId` (FK → `AdminUser`, `Cascade`), `tokenHash` (unique, hashed), `expiresAt`, `revokedAt`, `userAgent`, `ipAddress`, `createdAt`.

### 3.2 Project Management
- **`Project`**: `id` (UUID PK), `slug` (unique), `name`, `location`, `category` (`ProjectCategory`), `lifecycleStatus` (`ProjectLifecycleStatus`), `statusLabel`, `publishStatus` (`PublishStatus`), `shortSummary`, `description`, `overview`, `completionYear`, `coverMediaId` (FK → `MediaAsset`, `SetNull`), `isFeatured`, `isFlagship`, `sortOrder`, `publishedAt`, `createdAt`, `updatedAt`.
- **`ProjectSite`**: `id` (UUID PK), `siteId` (FK → `Site`, `Cascade`), `projectId` (FK → `Project`, `Cascade`), `isPrimary`, `isFeatured`, `displayOrder`, `createdAt`, `updatedAt`. Unique `[siteId, projectId]`.
- **`ProjectGalleryItem`**: `id` (UUID PK), `projectId` (FK → `Project`, `Cascade`), `mediaId` (FK → `MediaAsset`, `Restrict`), `altText`, `caption`, `sortOrder`, `createdAt`, `updatedAt`.
- **`ProjectHighlight`**: `id` (UUID PK), `projectId` (FK → `Project`, `Cascade`), `text`, `sortOrder`, `createdAt`, `updatedAt`.
- **`ProjectSectorDetail`**: `id` (UUID PK), `projectId` (unique FK → `Project`, `Cascade`), `eyebrow`, `heading`, `description`, `verificationNote`, `createdAt`, `updatedAt`.
- **`ProjectSectorInfoCard`**: `id` (UUID PK), `sectorDetailId` (FK → `ProjectSectorDetail`, `Cascade`), `label`, `value`, `detail`, `sortOrder`, `createdAt`, `updatedAt`.
- **`ProjectSectorHighlight`**: `id` (UUID PK), `sectorDetailId` (FK → `ProjectSectorDetail`, `Cascade`), `text`, `sortOrder`, `createdAt`, `updatedAt`.

### 3.3 CMS Content & Revisions
- **`Page`**: `id` (UUID PK), `siteId` (FK → `Site`, `Cascade`), `slug`, `title`, `pageType` (`PageType`), `publishStatus` (`PublishStatus`), `publishedAt`, `createdAt`, `updatedAt`. Unique `[siteId, slug]`.
- **`PageSection`**: `id` (UUID PK), `pageId` (FK → `Page`, `Cascade`), `sectionKey`, `sectionType` (`PageSectionType`), `title`, `subtitle`, `body`, `ctaLabel`, `ctaHref`, `mediaId` (FK → `MediaAsset`, `SetNull`), `content` (JSONB, validated per `sectionType`), `sortOrder`, `isVisible`, `createdAt`, `updatedAt`. Unique `[pageId, sectionKey]`.
- **`ContentRevision`**: `id` (UUID PK), `siteId` (FK → `Site`, `SetNull`), `entityType` (`RevisionEntityType`), `entityId`, `pageId` (FK → `Page`, `Cascade`), `projectId` (FK → `Project`, `Cascade`), `version`, `publishStatus`, `snapshot` (JSONB), `changeSummary`, `isPublishedSnapshot`, `createdById` (FK → `AdminUser`, `SetNull`), `createdAt`. Unique `[entityType, entityId, version]`.

### 3.4 Media
- **`MediaAsset`**: `id` (UUID PK), `siteId` (FK → `Site`, `SetNull`), `isShared`, `fileName`, `mimeType`, `mediaType` (`MediaType`), `sizeBytes`, `storageKey` (unique), `publicUrl`, `altText`, `width`, `height`, `uploadedById` (FK → `AdminUser`, `SetNull`), `createdAt`, `updatedAt`.

### 3.5 Leads & CRM
- **`Enquiry`**: `id` (UUID PK), `siteId` (FK → `Site`, `Restrict`), `projectId` (FK → `Project`, `SetNull`), `projectNameSnapshot`, `projectSlugSnapshot`, `fullName`, `email`, `mobile`, `message`, `consentAccepted`, `source` (`EnquirySource`), `status` (`EnquiryStatus`), `createdAt`, `updatedAt`.
- **`EnquiryNote`**: `id` (UUID PK), `enquiryId` (FK → `Enquiry`, `Cascade`), `authorId` (FK → `AdminUser`, `SetNull`), `note`, `isInternal`, `createdAt`, `updatedAt`.
- **`EnquiryStatusHistory`**: `id` (UUID PK), `enquiryId` (FK → `Enquiry`, `Cascade`), `fromStatus` (`EnquiryStatus?`), `toStatus` (`EnquiryStatus`), `changedById` (FK → `AdminUser`, `SetNull`), `reason`, `createdAt`.

### 3.6 Other Content & Governance
- **`Testimonial`**: `id` (UUID PK), `siteId` (FK → `Site`, `Cascade`), `projectId` (FK → `Project`, `SetNull`), `customerName`, `designation`, `projectName`, `quote`, `photoMediaId` (FK → `MediaAsset`, `SetNull`), `publishStatus` (`PublishStatus`), `sortOrder`, `publishedAt`, `createdAt`, `updatedAt`.
- **`SeoMeta`**: `id` (UUID PK), `siteId` (FK → `Site`, `Cascade`), `entityType` (`SeoEntityType`), `entityId`, `routePath`, `title`, `description`, `keywords` (`String[]`), `ogImageMediaId` (FK → `MediaAsset`, `SetNull`), `canonicalUrl`, `noIndex`, `createdAt`, `updatedAt`. Unique `[siteId, entityType, entityId]` and `[siteId, routePath]`.
- **`SiteSetting`**: `id` (UUID PK), `siteId` (FK → `Site`, `Cascade`), `key`, `valueType` (`SettingValueType`), `stringValue`, `numberValue`, `booleanValue`, `jsonValue`, `description`, `createdAt`, `updatedAt`. Unique `[siteId, key]`.
- **`AuditLog`**: `id` (UUID PK), `actorId` (FK → `AdminUser`, `SetNull`), `siteId` (FK → `Site`, `SetNull`), `action` (`AuditAction`), `entityType`, `entityId`, `metadata` (JSONB), `ipAddress`, `userAgent`, `createdAt`.

---

## 4. Migration & Seeding Process

All schema changes use version-controlled Prisma 7 migrations configured via `prisma7.config.ts` (never `prisma db push`):

```bash
# 1. Format & validate schema
npx prisma format --config prisma7.config.ts
npx prisma validate --config prisma7.config.ts

# 2. Generate Prisma Client into src/generated/prisma
npx prisma generate --config prisma7.config.ts

# 3. Create & apply migration
npx prisma migrate dev --name <migration_name> --config prisma7.config.ts

# 4. Run idempotent site seed (skd-empire & skd-india only)
npx prisma db seed --config prisma7.config.ts
```
